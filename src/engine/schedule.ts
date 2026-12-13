import type { PlanBlock, Task } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { compareOpen } from '../lib/stats.ts';
import type { PlannedBlock } from './capacity.ts';
import { scaledEstimate } from './estimates.ts';
import { discountMissed } from './missed.ts';
import { DEFAULT_TASK_MIN } from './order.ts';
import { planWeek } from './planner.ts';
import type { PlanInput, PlanResult } from './planner.ts';
import { planTasks } from './taskplan.ts';
import type { TaskRisk } from './taskplan.ts';
import { ceilTo } from './time.ts';

/**
 * Bộ xếp lịch hoàn chỉnh: việc có hạn được xếp trước (đúng giờ, đúng hạn), mục tiêu tuần lấp phần chỗ còn lại,
 * rồi mỗi khối của lĩnh vực được gắn một việc cụ thể để người học mở ra là biết làm gì.
 */
export interface ScheduleInput extends PlanInput {
  tasks: readonly Task[];
  spent: Readonly<Record<string, number>>; // phút đã học cho từng việc
  bias?: number | null;
  horizonDays?: number;
  runningBlockId?: string | null; // khối đang chạy timer: không bị coi là đã quá giờ
}

export interface ScheduleResult extends PlanResult {
  taskRisks: TaskRisk[];
  taskMin: number; // phút đã xếp cho việc có hạn trong tuần đang xem
  usedReserve: boolean;
}

const byDayStart = (a: PlannedBlock, b: PlannedBlock): number =>
  a.day === b.day ? a.start_min - b.start_min : a.day < b.day ? -1 : 1;

/** Gắn việc cụ thể cho các khối lĩnh vực còn chưa có việc: việc gấp trước, mỗi việc đủ thời lượng ước lượng thì chuyển sang việc kế. */
function labelAreaBlocks(
  blocks: PlannedBlock[],
  tasks: readonly Task[],
  spent: Readonly<Record<string, number>>,
  scheduledMin: Map<string, number>,
  bias: number | null,
): PlannedBlock[] {
  const need = new Map<string, number>();
  for (const t of tasks) {
    if (t.status !== 'TODO') continue;
    const total = scaledEstimate(t.estimated_minutes, bias, DEFAULT_TASK_MIN);
    need.set(t.id, ceilTo(Math.max(0, total - (spent[t.id] ?? 0) - (scheduledMin.get(t.id) ?? 0))));
  }
  const open = tasks.filter((t) => t.status === 'TODO').sort(compareOpen);
  return blocks.map((b) => {
    if (b.task_id) return b;
    const t = open.find((x) => x.area_id === b.area_id && (need.get(x.id) ?? 0) > 0);
    if (!t) return b;
    need.set(t.id, (need.get(t.id) ?? 0) - (b.end_min - b.start_min));
    return { ...b, task_id: t.id, title: t.title };
  });
}

export function planSchedule(input: ScheduleInput): ScheduleResult {
  const we = addDays(input.weekStart, 6);
  const fromDay = input.fromDay > input.weekStart ? input.fromDay : input.weekStart;
  const bias = input.bias ?? null;
  // Khối đã quá giờ mà chưa làm không được tính là đã phủ: phần chưa làm phải được xếp bù vào khung còn lại.
  const keep = discountMissed(input.keep, fromDay, input.nowMin, input.runningBlockId ?? null);

  const tasksRes = planTasks({
    fromDay,
    nowMin: input.nowMin,
    horizonDays: input.horizonDays,
    tasks: input.tasks,
    areas: input.areas,
    spent: input.spent,
    keep,
    fixed: input.fixed,
    restDays: input.restDays,
    prefs: input.prefs,
    bias,
    // Chưa đặt mục tiêu giờ nào thì việc không hạn cũng vào lịch (mỗi ngày tối đa 90 phút), để lịch không trống trơn.
    fillPerDayMin: input.areas.some((a) => a.kind === 'target' && (input.targets[a.id] ?? 0) > 0) ? 0 : 90,
  });

  // Khối việc nằm trong tuần được tính như đã giữ chỗ: chiếm khe và được tính vào mục tiêu của lĩnh vực.
  const weekKeep = keep.filter((b) => b.day >= input.weekStart && b.day <= we);
  const taskKeep: PlanBlock[] = tasksRes.blocks
    .filter((b) => b.day <= we)
    .map((b, i) => ({
      id: `task-${i}`,
      day: b.day,
      start_min: b.start_min,
      end_min: b.end_min,
      area_id: b.area_id,
      task_id: b.task_id ?? null,
      title: b.title ?? null,
      status: 'planned',
      source: 'auto',
      locked: false,
    }));
  const week = planWeek({ ...input, keep: [...weekKeep, ...taskKeep] });

  const scheduledMin = new Map<string, number>();
  const add = (id: string | null | undefined, m: number): void => {
    if (id) scheduledMin.set(id, (scheduledMin.get(id) ?? 0) + m);
  };
  for (const b of tasksRes.blocks) add(b.task_id, b.end_min - b.start_min);
  for (const b of keep) if (b.status === 'planned' && b.day >= fromDay) add(b.task_id, b.end_min - b.start_min);
  const labeled = labelAreaBlocks(week.blocks, input.tasks, input.spent, scheduledMin, bias);

  const blocks = [...tasksRes.blocks, ...labeled].sort(byDayStart);
  const inWeek = blocks.filter((b) => b.day <= we);
  const planned: Record<string, number> = {};
  for (const b of inWeek) planned[b.area_id] = (planned[b.area_id] ?? 0) + (b.end_min - b.start_min);
  const taskMin = tasksRes.blocks.filter((b) => b.day <= we).reduce((s, b) => s + (b.end_min - b.start_min), 0);

  return {
    ...week,
    blocks,
    planned,
    capacityMin: week.capacityMin + taskMin,
    taskRisks: tasksRes.risks,
    taskMin,
    usedReserve: tasksRes.usedReserve,
  };
}
