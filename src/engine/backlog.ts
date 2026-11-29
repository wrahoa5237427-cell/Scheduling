import type { Task } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { compareOpen } from '../lib/stats.ts';
import { scaledEstimate } from './estimates.ts';

export interface BacklogDay {
  day: string;
  tasks: Task[];
  minutes: number;
}
export interface BacklogPlan {
  days: BacklogDay[];
  totalMin: number;
  perDayMin: number;
}

/**
 * Trải việc tồn ra nhiều ngày theo sức chứa mỗi ngày, không đổi hạn của việc nào. Việc gần hạn trước,
 * bỏ qua ngày nghỉ. Một việc dài hơn sức chứa một ngày được đặt riêng một ngày (không cắt giữa chừng).
 */
export function spreadBacklog(
  tasks: Task[],
  opts: { today: string; perDayMin: number; maxDays?: number; restDays?: ReadonlySet<string>; bias?: number | null },
): BacklogPlan {
  const open = tasks.filter((t) => t.status === 'TODO').sort(compareOpen);
  const maxDays = opts.maxDays ?? 30;
  const days: BacklogDay[] = [];
  let totalMin = 0;
  let i = 0;
  let cursor = opts.today;
  for (let guard = 0; i < open.length && days.length < maxDays && guard < 400; guard++) {
    if (opts.restDays?.has(cursor)) {
      cursor = addDays(cursor, 1);
      continue;
    }
    const list: Task[] = [];
    let used = 0;
    while (i < open.length) {
      const m = scaledEstimate(open[i].estimated_minutes, opts.bias ?? null);
      if (list.length > 0 && used + m > opts.perDayMin) break;
      list.push(open[i]);
      used += m;
      i += 1;
    }
    days.push({ day: cursor, tasks: list, minutes: used });
    totalMin += used;
    cursor = addDays(cursor, 1);
  }
  for (; i < open.length; i++) totalMin += scaledEstimate(open[i].estimated_minutes, opts.bias ?? null);
  return { days, totalMin, perDayMin: opts.perDayMin };
}
