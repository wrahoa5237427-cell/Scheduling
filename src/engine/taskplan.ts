import type { AreaId, FixedBlock, PlanBlock, Prefs, Priority, Task } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { PRIORITY_RANK } from '../lib/stats.ts';
import { buildDays } from './capacity.ts';
import type { DayWork, PlannedBlock } from './capacity.ts';
import { scaledEstimate } from './estimates.ts';
import { safePrefs } from './guard.ts';
import { DEFAULT_TASK_MIN } from './order.ts';
import type { PlanArea } from './planner.ts';
import { ceilTo, clamp, floorTo, partOf } from './time.ts';

/**
 * Xếp từng việc vào đúng giờ trong ngày.
 *
 *  - Việc đã quá hạn xếp trước (làm sớm nhất có thể), rồi tới việc có hạn gần nhất, rồi mức ưu tiên.
 *  - Việc dài được chia nhỏ và rải đều tới hạn thay vì dồn vào một ngày. Mỗi lần chia khoảng `focus_min`, và không mảnh
 *    nào ngắn hơn `min_block` (trừ mảnh cuối của việc), để người học không phải đổi việc liên tục.
 *  - Chỉ dùng khe học thật (đã trừ việc cố định, giờ ăn, nghỉ, đi lại). Trước hết dùng trong ngân sách mỗi ngày
 *    (đã chừa dự phòng); chỉ khi sắp quá hạn mà vẫn thiếu chỗ mới dùng cả phần dự phòng, nhưng không vượt trần ngày.
 *  - Không đủ chỗ trước hạn thì báo thẳng (TaskRisk), không âm thầm nhồi vào ngày nghỉ hay ngoài giờ.
 *  - Khi thiếu chỗ, việc ưu tiên thấp nhường chỗ cho việc ưu tiên cao: nếu một việc ưu tiên cao không đủ chỗ trước hạn
 *    mà có việc ưu tiên thấp hơn đang chiếm chỗ trong khoảng đó, việc ưu tiên thấp bị dời xuống cuối rồi xếp lại, và chỉ giữ
 *    kết quả mới khi tổng mức thiếu (có trọng số theo ưu tiên) giảm đi.
 *  - Việc thuộc lĩnh vực `limit` không bao giờ được xếp. Thời gian đã học cho việc được trừ khỏi phần cần xếp.
 */
export interface TaskRisk {
  task_id: string;
  title: string;
  area_id: AreaId;
  due: string | null;
  missingMin: number; // phút chưa tìm được chỗ trước hạn
  overdue: boolean; // hạn đã qua từ trước hôm nay
}

export interface TaskPlanInput {
  fromDay: string;
  nowMin?: number; // với fromDay: không xếp trước giờ này
  horizonDays?: number; // số ngày nhìn trước, mặc định 14
  tasks: readonly Task[];
  areas: readonly PlanArea[];
  spent: Readonly<Record<string, number>>; // phút đã học cho từng việc (theo task_id)
  keep: readonly PlanBlock[]; // các khối được giữ nguyên: chiếm chỗ, và phần của việc đã có khối thì không xếp lại
  fixed: FixedBlock[];
  restDays: ReadonlySet<string>;
  prefs: Prefs;
  bias?: number | null; // hệ số thực tế so với ước lượng
  /** Có giá trị thì việc không hạn (hoặc hạn xa) cũng được xếp, tối đa chừng này phút mỗi ngày, trong 7 ngày tới. */
  fillPerDayMin?: number;
}

export interface TaskPlanResult {
  blocks: PlannedBlock[];
  risks: TaskRisk[];
  plannedMin: number;
  usedReserve: boolean; // có phải dùng đến phần dự phòng để kịp hạn không
}

const RISK_WEIGHT: Record<Priority, number> = { HIGH: 4, MEDIUM: 2, LOW: 1 };

function slotScore(startMin: number, area: PlanArea, prefs: Prefs): number {
  const part = partOf(startMin);
  let score = 0;
  if (area.preferred_part !== 'any' && part === area.preferred_part) score += 50;
  if (prefs.best_part !== 'any' && part === prefs.best_part) score += area.weight * 15;
  return score - startMin / 200;
}

/** Đặt tối đa `want` phút của một việc vào ngày này, nối tiếp trong các khe còn chỗ. Trả số phút đã đặt. */
function placeInDay(day: DayWork, task: Task, area: PlanArea, want: number, need: number, prefs: Prefs, reserve: boolean): number {
  const cap = Math.max(0, prefs.day_cap_min - day.keptMin - day.used);
  const room = reserve ? cap : Math.min(cap, Math.max(0, day.budget - day.used));
  let todo = Math.min(want, floorTo(room));
  let placed = 0;
  const order = day.slots
    .map((s) => ({ s, score: slotScore(s.start, area, prefs) }))
    .sort((a, b) => b.score - a.score || a.s.start - b.s.start);
  for (const { s } of order) {
    if (todo < 5) break;
    const free = floorTo(s.end - s.cursor);
    if (free < 5) continue;
    const len = Math.min(todo, free);
    // Không nhồi mảnh ngắn vào chỗ thừa của khối trước (đổi việc liên tục rất mất sức): mảnh phải dài ít nhất min_block,
    // trừ khi phần còn lại của việc ngắn hơn thế, lúc đó mảnh phải đủ chứa trọn phần còn lại.
    if (len < Math.min(prefs.min_block, need - placed)) continue;
    day.placed.push({ day: day.day, start_min: s.cursor, end_min: s.cursor + len, area_id: area.id, task_id: task.id, title: task.title });
    s.cursor += len;
    s.taken = true;
    day.used += len;
    todo -= len;
    placed += len;
  }
  return placed;
}

/** Gộp các mảnh liền nhau của cùng một việc trong cùng một ngày thành một khối. */
function mergeAdjacent(blocks: PlannedBlock[]): PlannedBlock[] {
  const out: PlannedBlock[] = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (last && last.day === b.day && last.task_id === b.task_id && last.area_id === b.area_id && last.end_min === b.start_min) {
      last.end_min = b.end_min;
    } else out.push({ ...b });
  }
  return out;
}

interface Ctx {
  input: TaskPlanInput;
  prefs: Prefs;
  endDay: string;
  areaOf: Map<AreaId, PlanArea>;
  keptMin: Map<string, number>;
  taskById: Map<string, Task>;
}
interface Run {
  days: DayWork[];
  risks: TaskRisk[];
  usedReserve: boolean;
}

/** Xếp các việc có hạn theo đúng thứ tự `order` lên sức chứa mới dựng. */
function runOrder(ctx: Ctx, order: readonly Task[]): Run {
  const { input, prefs } = ctx;
  const days = buildDays({
    fromDay: input.fromDay,
    endDay: ctx.endDay,
    nowMin: input.nowMin,
    fixed: input.fixed,
    keep: input.keep,
    restDays: input.restDays,
    prefs,
  });
  const risks: TaskRisk[] = [];
  let usedReserve = false;
  for (const t of order) {
    const area = ctx.areaOf.get(t.area_id) as PlanArea;
    const total = scaledEstimate(t.estimated_minutes, input.bias ?? null, DEFAULT_TASK_MIN);
    const need = ceilTo(Math.max(0, total - (input.spent[t.id] ?? 0) - (ctx.keptMin.get(t.id) ?? 0)));
    if (need < 5) continue;
    const due = t.due_date as string;
    const overdue = due < input.fromDay;
    const effDue = overdue ? addDays(input.fromDay, 1) : due; // việc quá hạn: làm trong hôm nay và ngày mai
    const allowed = days.filter((d) => d.day <= effDue);
    let left = need;
    if (allowed.length > 0) {
      // Lượt 1: rải đều tới hạn. Lượt 2: lấp tiếp trong ngân sách. Lượt 3: dùng cả phần dự phòng nếu sắp hết ngày.
      const perDay = Math.max(ceilTo(prefs.focus_min), ceilTo(left / allowed.length));
      for (const pass of [1, 2, 3] as const) {
        for (const d of allowed) {
          if (left < 5) break;
          const got = placeInDay(d, t, area, pass === 1 ? Math.min(left, perDay) : left, left, prefs, pass === 3);
          left -= got;
          if (pass === 3 && got > 0) usedReserve = true;
        }
        if (left < 5) break;
      }
    }
    if (left >= 5) risks.push({ task_id: t.id, title: t.title, area_id: t.area_id, due, missingMin: left, overdue });
  }
  return { days, risks, usedReserve };
}

/** Mức thiếu chỗ có trọng số: việc ưu tiên cao và việc quá hạn nặng hơn. Càng nhỏ càng tốt. */
function riskScore(risks: readonly TaskRisk[], ctx: Ctx): number {
  return risks.reduce((s, r) => s + RISK_WEIGHT[ctx.taskById.get(r.task_id)?.priority ?? 'MEDIUM'] * r.missingMin * (r.overdue ? 2 : 1), 0);
}

/**
 * Xếp theo hạn gần nhất; nếu có việc ưu tiên cao không đủ chỗ trước hạn thì thử dời các việc ưu tiên thấp hơn
 * (đang chiếm chỗ trong khoảng đó) xuống cuối, giữ kết quả mới chỉ khi nó thật sự giảm mức thiếu có trọng số.
 */
function rebalance(ctx: Ctx, base: readonly Task[]): Run {
  let order: readonly Task[] = base;
  let best = runOrder(ctx, order);
  const tried = new Set<string>();
  for (let iter = 0; iter < 12 && best.risks.length > 0; iter++) {
    const worst = [...best.risks].sort((a, b) => {
      const pa = PRIORITY_RANK[ctx.taskById.get(a.task_id)?.priority ?? 'MEDIUM'];
      const pb = PRIORITY_RANK[ctx.taskById.get(b.task_id)?.priority ?? 'MEDIUM'];
      return pa - pb || (a.due ?? '') .localeCompare(b.due ?? '') || a.task_id.localeCompare(b.task_id);
    })[0];
    const wt = ctx.taskById.get(worst.task_id) as Task;
    const limit = worst.overdue ? addDays(ctx.input.fromDay, 1) : (worst.due as string);
    const placedBy = new Map<string, number>();
    for (const d of best.days) {
      if (d.day > limit) continue;
      for (const b of d.placed) if (b.task_id && b.task_id !== wt.id) placedBy.set(b.task_id, (placedBy.get(b.task_id) ?? 0) + (b.end_min - b.start_min));
    }
    const donors = order
      .filter((t) => PRIORITY_RANK[t.priority] > PRIORITY_RANK[wt.priority] && (placedBy.get(t.id) ?? 0) > 0 && !tried.has(`${wt.id}>${t.id}`))
      .sort(
        (a, b) =>
          PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] ||
          (b.due_date ?? '').localeCompare(a.due_date ?? '') ||
          (placedBy.get(b.id) ?? 0) - (placedBy.get(a.id) ?? 0) ||
          a.id.localeCompare(b.id),
      );
    if (donors.length === 0) break;
    const donor = donors[0];
    tried.add(`${wt.id}>${donor.id}`);
    const nextOrder = [...order.filter((t) => t.id !== donor.id), donor];
    const next = runOrder(ctx, nextOrder);
    if (riskScore(next.risks, ctx) < riskScore(best.risks, ctx)) {
      order = nextOrder;
      best = next;
    }
  }
  return best;
}

export function planTasks(input: TaskPlanInput): TaskPlanResult {
  const prefs = safePrefs(input.prefs);
  const horizon = clamp(Math.round(input.horizonDays ?? 14), 1, 28);
  const endDay = addDays(input.fromDay, horizon - 1);
  const areaOf = new Map(input.areas.map((a) => [a.id, a] as const));
  const weight = (t: Task): number => areaOf.get(t.area_id)?.weight ?? 1;

  // Phần việc đã có khối được giữ nguyên thì không xếp lại.
  const keptMin = new Map<string, number>();
  for (const b of input.keep) {
    if (b.task_id && b.status === 'planned' && b.day >= input.fromDay) {
      keptMin.set(b.task_id, (keptMin.get(b.task_id) ?? 0) + (b.end_min - b.start_min));
    }
  }

  const mustDo = input.tasks
    .filter((t) => t.status === 'TODO' && t.due_date !== null && t.due_date <= endDay && areaOf.get(t.area_id)?.kind === 'target')
    .sort((a, b) => {
      const da = a.due_date as string;
      const db = b.due_date as string;
      const oa = da < input.fromDay ? 0 : 1;
      const ob = db < input.fromDay ? 0 : 1;
      if (oa !== ob) return oa - ob;
      if (da !== db) return da < db ? -1 : 1;
      return (
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        weight(b) - weight(a) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id)
      );
    });

  const ctx: Ctx = { input, prefs, endDay, areaOf, keptMin, taskById: new Map(input.tasks.map((t) => [t.id, t] as const)) };
  const { days, risks, usedReserve } = rebalance(ctx, mustDo);

  // Việc không hạn hoặc hạn xa: chỉ xếp khi người dùng chưa đặt mục tiêu giờ nào, để lịch không trống trơn.
  const fillPerDay = Math.max(0, Math.round(input.fillPerDayMin ?? 0));
  if (fillPerDay >= 5) {
    const fillEnd = addDays(input.fromDay, 6);
    const fillers = input.tasks
      .filter((t) => t.status === 'TODO' && (t.due_date === null || t.due_date > endDay) && areaOf.get(t.area_id)?.kind === 'target')
      .sort((a, b) => {
        const da = a.due_date ?? '9999-12-31';
        const db = b.due_date ?? '9999-12-31';
        return (
          (da < db ? -1 : da > db ? 1 : 0) ||
          PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
          weight(b) - weight(a) ||
          a.created_at.localeCompare(b.created_at) ||
          a.id.localeCompare(b.id)
        );
      });
    const fillUsed = new Map<string, number>();
    for (const t of fillers) {
      const area = areaOf.get(t.area_id) as PlanArea;
      const total = scaledEstimate(t.estimated_minutes, input.bias ?? null, DEFAULT_TASK_MIN);
      let left = ceilTo(Math.max(0, total - (input.spent[t.id] ?? 0) - (keptMin.get(t.id) ?? 0)));
      for (const d of days) {
        if (left < 5) break;
        if (d.day > fillEnd) break;
        const room = floorTo(fillPerDay - (fillUsed.get(d.day) ?? 0));
        if (room < 5) continue;
        const got = placeInDay(d, t, area, Math.min(left, room, ceilTo(prefs.focus_min)), left, prefs, false);
        left -= got;
        fillUsed.set(d.day, (fillUsed.get(d.day) ?? 0) + got);
      }
    }
  }

  const blocks = mergeAdjacent(
    days.flatMap((d) => d.placed).sort((a, b) => (a.day === b.day ? a.start_min - b.start_min : a.day < b.day ? -1 : 1)),
  );
  const plannedMin = blocks.reduce((s, b) => s + (b.end_min - b.start_min), 0);
  return { blocks, risks, plannedMin, usedReserve };
}
