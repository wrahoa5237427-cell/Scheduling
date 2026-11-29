import type { Outcome, TimeEntry } from '../types.ts';
import { clamp, minutesOfDay, partLabel, partOf } from './time.ts';
import type { Part } from './time.ts';

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export const MIN_YIELD_SAMPLES = 5;

/**
 * Tỷ lệ thời gian thực học so với thời gian dự định của phiên (trung vị, không dùng trung bình
 * vì phiên bỏ dở kéo trung bình lệch). Null khi chưa đủ dữ liệu.
 */
export function yieldFactor(entries: TimeEntry[], nowMs: number, windowDays = 14): number | null {
  const since = nowMs - windowDays * 86_400_000;
  const ratios = entries
    .filter(
      (e) =>
        e.planned_seconds !== null && e.planned_seconds >= 600 && new Date(e.started_at).getTime() >= since,
    )
    .map((e) => Math.min(1.2, e.duration_seconds / (e.planned_seconds as number)));
  if (ratios.length < MIN_YIELD_SAMPLES) return null;
  return clamp(Math.round(median(ratios) * 100) / 100, 0.5, 1);
}

export interface OutcomeCounts {
  done: number;
  partial: number;
  wandering: number;
  unrated: number;
  rated: number;
}
export function outcomeCounts(entries: TimeEntry[]): OutcomeCounts {
  const c: Record<Outcome | 'unrated', number> = { done: 0, partial: 0, wandering: 0, unrated: 0 };
  for (const e of entries) c[e.outcome ?? 'unrated'] += 1;
  return { ...c, rated: c.done + c.partial + c.wandering };
}

export interface PartStat {
  part: Part;
  sessions: number;
  doneRate: number; // 0..1, tỷ lệ phiên "xong"
}
export interface PartStats {
  parts: PartStat[];
  reliable: boolean;
}

export const MIN_PART_SESSIONS = 10;
export const MIN_TOTAL_SESSIONS = 30;
export const MIN_SPAN_DAYS = 28;

/** Chỉ coi là đáng tin khi đủ số phiên, đủ số tuần và mỗi buổi đủ mẫu. */
export function partStats(entries: TimeEntry[]): PartStats {
  const rated = entries.filter((e) => e.outcome !== null);
  const groups = new Map<Part, { n: number; done: number }>();
  for (const e of rated) {
    const part = partOf(minutesOfDay(new Date(e.started_at)));
    const g = groups.get(part) ?? { n: 0, done: 0 };
    g.n += 1;
    if (e.outcome === 'done') g.done += 1;
    groups.set(part, g);
  }
  const parts: PartStat[] = [...groups.entries()]
    .filter(([, g]) => g.n >= MIN_PART_SESSIONS)
    .map(([part, g]) => ({ part, sessions: g.n, doneRate: g.done / g.n }));
  const times = rated.map((e) => new Date(e.started_at).getTime());
  const spanDays = times.length ? (Math.max(...times) - Math.min(...times)) / 86_400_000 : 0;
  return {
    parts,
    reliable: rated.length >= MIN_TOTAL_SESSIONS && spanDays >= MIN_SPAN_DAYS && parts.length >= 2,
  };
}

export interface Observation {
  id: string;
  text: string;
}

/** Tối đa 3 nhận xét, mỗi câu từ khuôn cố định và chỉ khi đủ dữ liệu. Không chẩn đoán, không so sánh người. */
export function observations(input: {
  entries: TimeEntry[];
  nowMs: number;
  daysThisWeek: number;
  targetDays: number;
}): Observation[] {
  const out: Observation[] = [];
  if (input.targetDays > 0) {
    out.push({
      id: 'rhythm',
      text: `Tuần này bạn đã học ${input.daysThisWeek} trong ${input.targetDays} ngày dự định.`,
    });
  }
  const y = yieldFactor(input.entries, input.nowMs);
  if (y !== null) {
    out.push({
      id: 'yield',
      text: `Trong 14 ngày gần đây, bạn thường học được khoảng ${Math.round(y * 100)}% thời gian dự định của mỗi phiên. Kế hoạch tuần sau sẽ tính theo mức này.`,
    });
  }
  const oc = outcomeCounts(input.entries);
  if (oc.rated >= 10 && oc.wandering / oc.rated >= 0.3) {
    out.push({
      id: 'wandering',
      text: `Khoảng ${Math.round((oc.wandering / oc.rated) * 100)}% phiên gần đây kết thúc ở trạng thái lan man. Thử phiên ngắn hơn, hoặc ghi sẵn bước đầu tiên từ hôm trước.`,
    });
  }
  const ps = partStats(input.entries);
  if (ps.reliable && out.length < 3) {
    const best = [...ps.parts].sort((a, b) => b.doneRate - a.doneRate)[0];
    out.push({
      id: 'part',
      text: `Buổi ${partLabel(best.part).toLowerCase()} có tỷ lệ phiên hoàn thành cao nhất (${best.sessions} phiên).`,
    });
  }
  return out.slice(0, 3);
}
