// Thử nghiệm bản thân (n-of-1): đổi MỘT thứ trong vài ngày, so với giai đoạn đối chiếu ngay trước đó.
//
// Vì sao có tính năng này: bằng chứng chung về từng mẹo rất khác nhau (có cái mạnh, có cái gần như không có),
// nên web không khẳng định mẹo nào "đúng", mà để chính người dùng kiểm trên số liệu của mình.
// Mọi kết luận đều có ngưỡng dữ liệu tối thiểu và luôn được gọi là "dấu hiệu", không phải bằng chứng.
import type { DayState, DriftDay, DriftLog, Experiment, ExperimentMetric, TimeEntry, Urge } from '../types.ts';
import { addDays, parseISODate, toISODate } from '../lib/dates.ts';
import { cleanLogs, dayDrift, deviceMinutes, medianOf, MIN_SESSION_SEC } from './drift.ts';
import { clamp, isoWeekday } from './time.ts';

export const EXPERIMENT_DAYS = 7;
export const BASELINE_DAYS = 7;
/** Số ngày tối thiểu có số liệu ở mỗi giai đoạn với chỉ số theo ngày. */
export const MIN_PHASE_DAYS = 5;
/** Số phiên tối thiểu (và số giờ học tối thiểu) ở mỗi giai đoạn với chỉ số theo phiên. */
export const MIN_PHASE_SESSIONS = 6;
export const MIN_PHASE_HOURS = 2;

export interface ExpData {
  entries: readonly TimeEntry[];
  logs: readonly DriftLog[];
  days: readonly DriftDay[];
  urges: readonly Urge[];
  dayStates: readonly DayState[];
}

interface MetricMeta {
  unit: 'day' | 'session';
  lowerBetter: boolean;
  /** Mức thay đổi tuyệt đối tối thiểu để gọi là có khác biệt (cùng đơn vị với chỉ số). */
  minAbs: number;
}
export const METRIC_META: Record<ExperimentMetric, MetricMeta> = {
  unplanned_min: { unit: 'day', lowerBetter: true, minAbs: 10 },
  device_min: { unit: 'day', lowerBetter: true, minAbs: 10 },
  wander_per_hour: { unit: 'session', lowerBetter: true, minAbs: 0.5 },
  done_rate: { unit: 'session', lowerBetter: false, minAbs: 0.1 },
};

interface PhaseValue {
  value: number | null;
  n: number;
  enough: boolean;
  usedDays: string[];
}

function localDay(iso: string): string | null {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : toISODate(new Date(t));
}

function daysIn(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) out.push(d);
  return out;
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

/** Ngày "có dùng web": có phiên học, lần ghi lướt, lần bấm Khoan đã, số liệu điện thoại hoặc đã đóng ngày. */
function activeDays(data: ExpData): Set<string> {
  const s = new Set<string>();
  for (const e of data.entries ?? []) {
    const d = e?.started_at ? localDay(e.started_at) : null;
    if (d) s.add(d);
  }
  for (const l of cleanLogs(data.logs)) s.add(l.day);
  for (const u of data.urges ?? []) if (u?.day) s.add(u.day);
  for (const d of data.days ?? []) if (d?.day) s.add(d.day);
  for (const ds of data.dayStates ?? []) if (ds?.day && ds.closed_at) s.add(ds.day);
  return s;
}

function sessionsIn(from: string, to: string, data: ExpData): { e: TimeEntry; day: string }[] {
  const out: { e: TimeEntry; day: string }[] = [];
  for (const e of data.entries ?? []) {
    if (!e || !(typeof e.duration_seconds === 'number' && e.duration_seconds >= MIN_SESSION_SEC)) continue;
    const day = localDay(e.started_at);
    if (day && day >= from && day <= to) out.push({ e, day });
  }
  return out;
}

function phaseValue(metric: ExperimentMetric, from: string, to: string, data: ExpData, active: Set<string>): PhaseValue {
  if (to < from) return { value: null, n: 0, enough: false, usedDays: [] };
  if (metric === 'unplanned_min' || metric === 'device_min') {
    const vals: number[] = [];
    const used: string[] = [];
    for (const day of daysIn(from, to)) {
      if (metric === 'device_min') {
        const m = deviceMinutes(day, data.days);
        if (m !== null) {
          vals.push(m);
          used.push(day);
        }
      } else if (active.has(day)) {
        vals.push(dayDrift(day, data.logs).unplanned);
        used.push(day);
      }
    }
    return { value: medianOf(vals), n: vals.length, enough: vals.length >= MIN_PHASE_DAYS, usedDays: used };
  }
  const sessions = sessionsIn(from, to, data);
  if (metric === 'wander_per_hour') {
    const hours = sessions.reduce((s, x) => s + x.e.duration_seconds / 3600, 0);
    const wander = sessions.reduce((s, x) => s + Math.max(0, Number(x.e.distractions) || 0), 0);
    return {
      value: hours > 0 ? wander / hours : null,
      n: sessions.length,
      enough: sessions.length >= MIN_PHASE_SESSIONS && hours >= MIN_PHASE_HOURS,
      usedDays: sessions.map((x) => x.day),
    };
  }
  const rated = sessions.filter((x) => x.e.outcome !== null && x.e.outcome !== undefined);
  const done = rated.filter((x) => x.e.outcome === 'done').length;
  return {
    value: rated.length > 0 ? done / rated.length : null,
    n: rated.length,
    enough: rated.length >= MIN_PHASE_SESSIONS,
    usedDays: rated.map((x) => x.day),
  };
}

const weekendShare = (days: string[]): number => (days.length === 0 ? 0 : days.filter((d) => isoWeekday(d) >= 6).length / days.length);

export type Verdict = 'insufficient' | 'better' | 'worse' | 'similar';
export interface ExperimentResult {
  state: 'waiting' | 'running' | 'complete';
  dayNumber: number;
  daysLeft: number;
  verdict: Verdict;
  /** Còn đang trong thời gian thử: kết quả có thể đổi. */
  provisional: boolean;
  baseline: number | null;
  trial: number | null;
  /** Với chỉ số "càng thấp càng tốt": thay đổi tương đối (-0.35 = giảm 35%). Với done_rate: chênh lệch tuyệt đối (0.12 = +12 điểm). */
  change: number | null;
  missing: { phase: 'baseline' | 'trial'; count: number; unit: 'day' | 'session' } | null;
  /** Hai giai đoạn có tỷ lệ ngày cuối tuần chênh nhau từ 25 điểm: so sánh có thể bị lệch. */
  weekendSkew: boolean;
  startDay: string;
  endDay: string;
}

/** So giai đoạn thử với giai đoạn đối chiếu. Thiếu dữ liệu ở bên nào thì nói rõ thiếu bao nhiêu, không đoán. */
export function evaluateExperiment(exp: Pick<Experiment, 'metric' | 'start_day' | 'days' | 'baseline_days'>, today: string, data: ExpData): ExperimentResult {
  const meta = METRIC_META[exp.metric] ?? METRIC_META.unplanned_min;
  const days = clamp(Math.round(Number.isFinite(exp.days) ? exp.days : EXPERIMENT_DAYS), 3, 28);
  const bl = clamp(Math.round(Number.isFinite(exp.baseline_days) ? exp.baseline_days : BASELINE_DAYS), 3, 28);
  const start = exp.start_day;
  const end = addDays(start, days - 1);
  const state = today < start ? 'waiting' : today > end ? 'complete' : 'running';
  const dayNumber = state === 'waiting' ? 0 : Math.min(days, diffDays(start, today) + 1);
  const active = activeDays(data);

  const baseTo = addDays(start, -1) < today ? addDays(start, -1) : today;
  const base = phaseValue(exp.metric, addDays(start, -bl), baseTo, data, active);
  const trial = phaseValue(exp.metric, start, today < end ? today : end, data, active);
  const need = meta.unit === 'day' ? MIN_PHASE_DAYS : MIN_PHASE_SESSIONS;
  const common = {
    state,
    dayNumber,
    daysLeft: state === 'complete' ? 0 : days - dayNumber,
    provisional: state !== 'complete',
    baseline: base.value,
    trial: trial.value,
    startDay: start,
    endDay: end,
  } as const;

  if (!base.enough) {
    return { ...common, verdict: 'insufficient', change: null, weekendSkew: false, missing: { phase: 'baseline', count: Math.max(1, need - base.n), unit: meta.unit } };
  }
  if (!trial.enough || base.value === null || trial.value === null) {
    return { ...common, verdict: 'insufficient', change: null, weekendSkew: false, missing: { phase: 'trial', count: Math.max(1, need - trial.n), unit: meta.unit } };
  }

  const diff = trial.value - base.value;
  let verdict: Verdict = 'similar';
  let change: number;
  if (exp.metric === 'done_rate') {
    change = diff;
    if (diff >= meta.minAbs) verdict = 'better';
    else if (diff <= -meta.minAbs) verdict = 'worse';
  } else if (base.value === 0) {
    change = trial.value === 0 ? 0 : 1;
    if (trial.value >= meta.minAbs) verdict = 'worse';
  } else {
    change = diff / base.value;
    if (change <= -0.2 && -diff >= meta.minAbs) verdict = 'better';
    else if (change >= 0.2 && diff >= meta.minAbs) verdict = 'worse';
  }
  const weekendSkew = Math.abs(weekendShare(base.usedDays) - weekendShare(trial.usedDays)) >= 0.25;
  return { ...common, verdict, change, weekendSkew, missing: null };
}

export interface StartPlan {
  startDay: string;
  /** 0 nghĩa là đủ dữ liệu đối chiếu, bắt đầu thay đổi ngay hôm nay. */
  waitDays: number;
  have: number;
  need: number;
  unit: 'day' | 'session';
}

/**
 * Chọn ngày bắt đầu áp dụng thay đổi. Nếu 7 ngày vừa qua chưa đủ số liệu để đối chiếu thì hẹn ngày bắt đầu
 * muộn hơn, để người dùng cứ dùng bình thường và ghi lại trong lúc chờ.
 */
export function planExperimentStart(metric: ExperimentMetric, today: string, baselineDays: number, data: ExpData): StartPlan {
  const meta = METRIC_META[metric] ?? METRIC_META.unplanned_min;
  const bl = clamp(Math.round(Number.isFinite(baselineDays) ? baselineDays : BASELINE_DAYS), 3, 28);
  const base = phaseValue(metric, addDays(today, -bl), addDays(today, -1), data, activeDays(data));
  const need = meta.unit === 'day' ? MIN_PHASE_DAYS : MIN_PHASE_SESSIONS;
  if (base.enough) return { startDay: today, waitDays: 0, have: base.n, need, unit: meta.unit };
  const missing = need - base.n;
  const wait = meta.unit === 'day' ? missing : clamp(Math.ceil(missing / 1.5), 1, 7);
  return { startDay: addDays(today, wait), waitDays: wait, have: base.n, need, unit: meta.unit };
}
