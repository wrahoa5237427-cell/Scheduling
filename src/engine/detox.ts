import type { DetoxDay, DetoxLevel, DetoxProgram, DetoxTier, DriftDay } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { SELF_QUESTIONS, TIERS, TIER_MINUTES, tasksOfLevel } from './detoxCatalog.ts';
import type { DetoxTask } from './detoxCatalog.ts';

/**
 * Logic thuần của Trại cai nghiện: phân mức hỗ trợ, nhiệm vụ bắt buộc, ngày đạt, và xét lên cấp, giữ cấp, lùi cấp.
 * Engine chỉ ĐỀ XUẤT. Việc đổi cấp luôn do người dùng bấm xác nhận. Lời lẽ không phán xét, không dùng từ "nghiện".
 */

export const MIN_BASELINE_DAYS = 5; // số ngày có số liệu tối thiểu để tính baseline
export const BASELINE_WINDOW = 14; // baseline lấy từ 14 ngày trước hôm nay
export const WINDOW_DAYS = 7; // cửa sổ xét cấp
export const NEEDED_DONE_DAYS = 5; // cần ít nhất 5 ngày đạt trong cửa sổ
export const MIN_WINDOW_DATA = 4; // cần ít nhất 4 ngày có số phút trong cửa sổ để so với baseline
export const REDUCTION_NEEDED_PCT = 20; // giảm ít nhất 20% so với baseline
export const BACK_FACTOR = 1.5; // 2 ngày liên tiếp vượt baseline 50% thì đề xuất lùi

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---------------------------------------------------------------- phân mức hỗ trợ

/** Số phút điện thoại của các ngày [hôm nay − 14, hôm qua]. Không tính hôm nay vì chưa hết ngày. */
export function recentMinutes(drift: readonly DriftDay[], today: string, window: number = BASELINE_WINDOW): number[] {
  const from = addDays(today, -window);
  const to = addDays(today, -1);
  return drift.filter((d) => d.day >= from && d.day <= to).map((d) => d.minutes);
}

export function tierFromMinutes(minutes: number): DetoxTier {
  if (minutes >= TIER_MINUTES.heavyFrom) return 'heavy';
  if (minutes >= TIER_MINUTES.moderateFrom) return 'moderate';
  return 'light';
}

/** Điểm 0 đến 15. Mỗi câu 0 đến 3; giá trị ngoài khoảng bị cắt về trong khoảng. */
export function selfScore(answers: readonly number[]): number {
  return answers.slice(0, SELF_QUESTIONS.length).reduce((s, a) => s + Math.min(3, Math.max(0, Math.round(a))), 0);
}

export function tierFromSelf(score: number): DetoxTier {
  if (score >= 10) return 'heavy';
  if (score >= 5) return 'moderate';
  return 'light';
}

const RANK: Record<DetoxTier, number> = { light: 0, moderate: 1, heavy: 2 };
const higher = (a: DetoxTier, b: DetoxTier): DetoxTier => (RANK[a] >= RANK[b] ? a : b);

export interface Assessment {
  tier: DetoxTier;
  basis: 'data' | 'self' | 'both';
  medianMin: number | null;
  dataDays: number;
  selfScore: number | null;
  baselineMin: number | null;
}

/**
 * Mức hỗ trợ = mức cao hơn của hai tín hiệu có được: số phút (cần ít nhất 5 trong 14 ngày gần nhất) và câu tự đánh giá.
 * Chọn mức cao hơn vì sai về phía thận trọng chỉ làm chương trình chậm và nhiều hỗ trợ hơn, còn sai về phía ngược lại dễ làm người ta bỏ cuộc.
 * Trả về null nếu không có tín hiệu nào.
 */
export function assessTier(i: { drift: readonly DriftDay[]; today: string; answers?: readonly number[] | null }): Assessment | null {
  const mins = recentMinutes(i.drift, i.today);
  const med = mins.length >= MIN_BASELINE_DAYS ? median(mins) : null;
  const answered = Array.isArray(i.answers) && i.answers.length === SELF_QUESTIONS.length;
  const score = answered ? selfScore(i.answers as readonly number[]) : null;
  const fromData = med === null ? null : tierFromMinutes(med);
  const fromSelf = score === null ? null : tierFromSelf(score);
  if (fromData === null && fromSelf === null) return null;
  const tier = fromData !== null && fromSelf !== null ? higher(fromData, fromSelf) : (fromData ?? fromSelf) as DetoxTier;
  return {
    tier,
    basis: fromData !== null && fromSelf !== null ? 'both' : fromData !== null ? 'data' : 'self',
    medianMin: med === null ? null : Math.round(med),
    dataDays: mins.length,
    selfScore: score,
    baselineMin: med === null ? null : Math.round(med),
  };
}

// ---------------------------------------------------------------- nhiệm vụ và ngày đạt

export function requiredTasks(level: DetoxLevel, tier: DetoxTier): DetoxTask[] {
  return tasksOfLevel(level).slice(0, TIERS[tier].requiredPerLevel);
}

export function optionalTasks(level: DetoxLevel, tier: DetoxTier): DetoxTask[] {
  return tasksOfLevel(level).slice(TIERS[tier].requiredPerLevel);
}

export interface DayContext {
  program: Pick<DetoxProgram, 'tier' | 'level' | 'started_on'>;
  days: readonly DetoxDay[];
  /** Các ngày có bấm Khoan đã (bảng urges). */
  urgeDays: ReadonlySet<string>;
}

/**
 * Việc `setup` tính là xong từ ngày tích đầu tiên (kể từ khi bắt đầu chương trình) về sau.
 * Việc `daily` chỉ tính ngày được tích. Việc tự động lấy từ dữ liệu có sẵn.
 */
export function taskDoneOn(task: DetoxTask, day: string, ctx: DayContext): boolean {
  if (task.auto === 'urge_today') return ctx.urgeDays.has(day);
  if (task.kind === 'daily') return ctx.days.some((d) => d.day === day && d.done.includes(task.id));
  return ctx.days.some((d) => d.day >= ctx.program.started_on && d.day <= day && d.done.includes(task.id));
}

export function isDayComplete(day: string, ctx: DayContext): boolean {
  const req = requiredTasks(ctx.program.level, ctx.program.tier);
  return req.length > 0 && req.every((t) => taskDoneOn(t, day, ctx));
}

export interface StripDay {
  day: string;
  state: 'done' | 'missed' | 'today' | 'before';
}

/** 7 chấm cho giao diện: ngày đạt, ngày chưa đạt, hôm nay (chưa đạt), hoặc ngày trước khi vào cấp này. */
export function weekStrip(program: DetoxProgram, days: readonly DetoxDay[], urgeDays: ReadonlySet<string>, today: string): StripDay[] {
  const ctx: DayContext = { program, days, urgeDays };
  const start = program.level_since > program.started_on ? program.level_since : program.started_on;
  const out: StripDay[] = [];
  for (let k = WINDOW_DAYS - 1; k >= 0; k--) {
    const day = addDays(today, -k);
    if (day < start) out.push({ day, state: 'before' });
    else if (isDayComplete(day, ctx)) out.push({ day, state: 'done' });
    else out.push({ day, state: day === today ? 'today' : 'missed' });
  }
  return out;
}

// ---------------------------------------------------------------- xét cấp

export type Action = 'advance' | 'hold' | 'back' | 'need_data' | 'maintain';

export interface EvalStats {
  eligibleDays: number;
  doneDays: number;
  minDays: number;
  windowMinutesDays: number;
  medianMin: number | null;
  baselineMin: number | null;
  reductionPct: number | null; // dương là giảm, âm là tăng
}

export interface Evaluation {
  action: Action;
  nextLevel: DetoxLevel | null;
  headline: string;
  detail: string;
  stats: EvalStats;
}

/** Baseline đã lưu, hoặc (nếu chưa có) trung vị 7 ngày đầu của chương trình khi đã có ít nhất 5 ngày số liệu. */
export function effectiveBaseline(program: Pick<DetoxProgram, 'baseline_min' | 'started_on'>, drift: readonly DriftDay[]): number | null {
  if (program.baseline_min !== null) return program.baseline_min;
  const from = program.started_on;
  const to = addDays(from, WINDOW_DAYS - 1);
  const mins = drift.filter((d) => d.day >= from && d.day <= to).map((d) => d.minutes);
  if (mins.length < MIN_BASELINE_DAYS) return null;
  const m = median(mins);
  return m === null ? null : Math.round(m);
}

const pctText = (r: number): string => (r >= 0 ? `giảm ${Math.round(r * 100)}%` : `tăng ${Math.round(-r * 100)}%`);

export function evaluateProgram(i: {
  program: DetoxProgram;
  days: readonly DetoxDay[];
  drift: readonly DriftDay[];
  urgeDays: ReadonlySet<string>;
  today: string;
}): Evaluation {
  const { program, today } = i;
  const info = TIERS[program.tier];
  const ctx: DayContext = { program, days: i.days, urgeDays: i.urgeDays };
  const start = program.level_since > program.started_on ? program.level_since : program.started_on;

  // Ngày được xét: 7 ngày gần nhất, từ khi vào cấp này. Hôm nay chỉ tính khi đã đạt, để ngày chưa hết không bị tính là hụt.
  const eligible: string[] = [];
  for (let k = WINDOW_DAYS - 1; k >= 0; k--) {
    const day = addDays(today, -k);
    if (day < start) continue;
    if (day === today && !isDayComplete(day, ctx)) continue;
    eligible.push(day);
  }
  const doneDays = eligible.filter((d) => isDayComplete(d, ctx)).length;

  const baseline = effectiveBaseline(program, i.drift);
  const mFrom = addDays(today, -WINDOW_DAYS);
  const mTo = addDays(today, -1);
  const winMins = i.drift.filter((d) => d.day >= mFrom && d.day <= mTo).map((d) => d.minutes);
  const med = winMins.length >= MIN_WINDOW_DATA ? median(winMins) : null;
  const reduction = baseline !== null && baseline > 0 && med !== null ? 1 - med / baseline : null;
  const stats: EvalStats = {
    eligibleDays: eligible.length,
    doneDays,
    minDays: info.minDaysAtLevel,
    windowMinutesDays: winMins.length,
    medianMin: med === null ? null : Math.round(med),
    baselineMin: baseline,
    reductionPct: reduction === null ? null : Math.round(reduction * 100),
  };

  // 1. Lùi nhẹ: hôm nay và hôm qua, hoặc hôm qua và hôm kia, đều vượt baseline từ 50% trở lên (trong cấp này).
  if (program.level > 1 && baseline !== null && baseline > 0) {
    const limit = baseline * BACK_FACTOR;
    const high = new Set(i.drift.filter((d) => d.minutes >= limit && d.day >= start && d.day <= today).map((d) => d.day));
    const recentPair = [today, addDays(today, -1)].some((d) => high.has(d) && high.has(addDays(d, -1)));
    if (recentPair) {
      const to = (program.level - 1) as DetoxLevel;
      return {
        action: 'back',
        nextLevel: to,
        headline: 'Mấy hôm nay hơi khó, và điều đó bình thường',
        detail: `Hai ngày liền số phút cao hơn mức ban đầu từ 50% trở lên. Bạn có thể lùi về cấp ${to} một thời gian để lấy lại nhịp rồi thử lại, hoặc ở lại cấp này nếu bạn muốn.`,
        stats,
      };
    }
  }

  // 2. Chưa đủ ngày ở cấp này.
  if (eligible.length < info.minDaysAtLevel) {
    const k = info.minDaysAtLevel - eligible.length;
    return {
      action: 'hold',
      nextLevel: null,
      headline: 'Cứ từ từ, chưa tới lúc xét sang cấp',
      detail: `Cần thêm ${k} ngày ở cấp này. Một thói quen mới cần thời gian: trung bình khoảng 66 ngày, và lỡ một ngày không ảnh hưởng đáng kể.`,
      stats,
    };
  }

  // 3. Chưa đủ ngày đạt.
  if (doneDays < NEEDED_DONE_DAYS) {
    return {
      action: 'hold',
      nextLevel: null,
      headline: 'Chưa đủ ngày để sang cấp',
      detail: `Bạn đạt ${doneDays} trong ${eligible.length} ngày gần đây, cần ít nhất ${NEEDED_DONE_DAYS}. Chọn việc nhỏ nhất trong danh sách và làm trước.`,
      stats,
    };
  }

  // 4. Cần số liệu để so với baseline.
  if (baseline === null || med === null) {
    return {
      action: 'need_data',
      nextLevel: null,
      headline: 'Cần thêm số liệu để tính tiến bộ',
      detail:
        baseline === null
          ? `Ghi số phút dùng điện thoại mỗi ngày (xem ở Thời gian sử dụng hoặc Digital Wellbeing). Cần ${MIN_BASELINE_DAYS} ngày đầu để đo mức ban đầu, rồi ${MIN_WINDOW_DATA} trong 7 ngày gần nhất.`
          : `Ghi số phút dùng điện thoại mỗi ngày. Cần ít nhất ${MIN_WINDOW_DATA} trong 7 ngày gần nhất để so với mức ban đầu.`,
      stats,
    };
  }

  // 5. So số phút với baseline (baseline bằng 0 nghĩa là không còn gì để giảm).
  // So sánh bằng số nguyên: 1 - 240/300 ra 0,19999999999999996 trong số thực nên đúng mốc 20% sẽ bị coi là chưa đủ.
  const reducedEnough = baseline <= 0 || med * 100 <= baseline * (100 - REDUCTION_NEEDED_PCT);
  if (reducedEnough) {
    if (program.level >= info.maxLevel) {
      return {
        action: 'maintain',
        nextLevel: null,
        headline: 'Bạn đang giữ rất tốt',
        detail: 'Bạn đã tới cấp cao nhất của mức này và giữ được. Cứ tiếp tục điểm danh. Muốn thử thêm thì tự chọn cấp cao hơn ở phần Đổi cấp.',
        stats,
      };
    }
    const to = (program.level + 1) as DetoxLevel;
    return {
      action: 'advance',
      nextLevel: to,
      headline: `Bạn sẵn sàng sang cấp ${to}`,
      detail: `Bạn làm đủ việc ở ${doneDays} trong ${eligible.length} ngày gần đây và số phút điện thoại ${reduction === null ? 'đã ở mức thấp' : pctText(reduction)} so với mức ban đầu. Sang cấp mới khi bạn thấy ổn, ở lại thêm vài ngày cũng không sao.`,
      stats,
    };
  }
  return {
    action: 'hold',
    nextLevel: null,
    headline: 'Việc đã làm đủ, số phút chưa giảm tới 20%',
    detail: `Mức hiện tại khoảng ${stats.medianMin} phút mỗi ngày so với ${baseline} lúc đầu (${reduction === null ? '' : pctText(reduction)}). Ở lại thêm vài ngày hoặc làm thêm một việc ở phần thêm. Bạn cũng có thể tự chuyển cấp nếu thấy ổn.`,
    stats,
  };
}

// ---------------------------------------------------------------- chương trình

export function startProgram(a: { tier: DetoxTier; today: string; baselineMin: number | null }): DetoxProgram {
  return { tier: a.tier, level: 1, level_since: a.today, started_on: a.today, baseline_min: a.baselineMin };
}

export function moveLevel(p: DetoxProgram, level: DetoxLevel, today: string): DetoxProgram {
  return { ...p, level, level_since: today };
}

export function toLevel(n: number): DetoxLevel | null {
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : null;
}

/** Hiện khối "Cần hỗ trợ" nổi bật: mức nhiều, hoặc 3 lần check-in gần nhất đều thèm mạnh (4 trở lên). */
export function supportEmphasis(program: Pick<DetoxProgram, 'tier'>, days: readonly DetoxDay[]): boolean {
  if (program.tier === 'heavy') return true;
  const recent = days
    .filter((d) => d.craving !== null)
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 3);
  return recent.length === 3 && recent.every((d) => (d.craving as number) >= 4);
}
