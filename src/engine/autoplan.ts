import type { Area, FixedBlock, PlanBlock, Prefs, Task } from '../types.ts';
import { stableHash } from '../lib/signature.ts';
import { isAutoReplaceable, isMissed, planHorizonEnd } from './missed.ts';

export interface SignatureInput {
  today: string;
  tasks: readonly Task[];
  targets: Readonly<Record<string, number>>; // mục tiêu phút của tuần đang xếp
  areas: readonly Area[];
  fixed: readonly FixedBlock[];
  restDays: ReadonlySet<string>;
  prefs: Prefs;
}

/**
 * Dấu vân tay của mọi thứ làm thay đổi kết quả xếp lịch. KHÔNG gồm các khối đã xếp (plan): nếu gồm, mỗi lần xếp lại
 * sẽ đổi dấu và kích hoạt lần xếp tiếp theo, vòng lặp không dừng.
 */
export function planSignature(i: SignatureInput): string {
  const p = i.prefs;
  return stableHash({
    today: i.today,
    tasks: i.tasks.filter((t) => t.status === 'TODO').map((t) => [t.id, t.area_id, t.due_date, t.estimated_minutes, t.priority]).sort(),
    targets: i.targets,
    areas: i.areas.map((a) => [a.id, a.kind, a.weight, a.preferred_part]).sort(),
    fixed: i.fixed.map((f) => [f.id, f.kind, f.weekday, f.on_date, f.start_min, f.end_min]).sort(),
    rest: [...i.restDays].sort(),
    prefs: [
      p.wake_min, p.sleep_min, p.transition_min, p.focus_min, p.min_block, p.max_block, p.day_cap_min,
      p.buffer_pct, p.best_part, p.morning_min, p.after_min, p.lunch_start_min, p.lunch_len_min,
      p.dinner_start_min, p.dinner_len_min,
    ],
  });
}

export interface AutoPlanState {
  sig: string; // dấu vân tay của dữ liệu đầu vào (không gồm chính các khối đã xếp)
  last: string | null; // dấu đã lưu sau lần xếp thành công gần nhất
  plan: readonly PlanBlock[];
  today: string;
  weekStart: string;
  nowMin: number;
  runningId: string | null;
}

export interface AutoPlanDecision {
  run: boolean;
  reason: 'data' | 'missed' | null;
  /** Dấu cần lưu nếu lần xếp này thành công: chính là trạng thái sau khi các khối tự xếp quá giờ đã bị thay. */
  stamp: string;
}

/**
 * Có cần xếp lại lịch lúc này không. Hàm thuần để test được vòng lặp:
 * - dữ liệu đầu vào đổi (dấu `sig` khác lần trước) thì xếp lại;
 * - có khối tự xếp quá giờ mà chưa làm thì xếp lại (lần xếp sẽ xóa các khối đó nên điều kiện tự hết);
 * - khối quá giờ mà engine không được xóa (người dùng thêm, đã khóa) chỉ gây MỘT lần xếp lại cho mỗi tập khối như vậy,
 *   vì tập đó được ghi vào `stamp`. Trước đây điều kiện này đúng mãi và lịch bị xếp lại liên tục.
 */
export function decideAutoPlan(s: AutoPlanState): AutoPlanDecision {
  const horizonEnd = planHorizonEnd(s.today, s.weekStart);
  const missed = s.plan.filter((b) => isMissed(b, s.today, s.nowMin, s.runningId));
  const replaceable = missed.filter((b) => isAutoReplaceable(b, s.today, horizonEnd, s.runningId));
  const pinned = missed.filter((b) => !isAutoReplaceable(b, s.today, horizonEnd, s.runningId));
  const stamp = `${s.sig}|${pinned.map((b) => b.id).sort().join(',')}`;
  if (s.last === stamp && replaceable.length === 0) return { run: false, reason: null, stamp };
  const cut = s.last === null ? -1 : s.last.indexOf('|');
  const lastSig = s.last === null ? null : cut < 0 ? s.last : s.last.slice(0, cut);
  const dataChanged = lastSig !== s.sig;
  return { run: true, reason: dataChanged ? 'data' : 'missed', stamp };
}
