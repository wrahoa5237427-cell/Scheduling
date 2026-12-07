import type { AreaId, Energy, Task } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { scaledEstimate } from './estimates.ts';
import { sortByEnergy } from './order.ts';

/**
 * Trong một khối học, nên làm việc cụ thể nào? Lấy các việc chưa xong cùng lĩnh vực, ưu tiên quá hạn và sắp đến hạn
 * (theo năng lượng hôm nay), rồi xếp vừa khít thời lượng khối. Luôn có ít nhất một việc nếu lĩnh vực còn việc.
 * Việc đầu tiên có thể dài hơn khối: khi đó người học chỉ cần làm bước đầu.
 */
export function suggestForBlock(input: {
  minutes: number;
  areaId: AreaId;
  tasks: Task[];
  today: string;
  energy: Energy | null;
  bias?: number | null;
  limit?: number;
  /** Việc đã được xếp sẵn cho khối này (nếu có và còn chưa xong): luôn đứng đầu. */
  taskId?: string | null;
}): Task[] {
  const limit = input.limit ?? 3;
  const horizon = addDays(input.today, 14);
  const open = input.tasks.filter((t) => t.status === 'TODO' && t.area_id === input.areaId);
  const near = open.filter((t) => t.due_date === null || t.due_date <= horizon);
  const own = input.taskId ? open.find((t) => t.id === input.taskId) : undefined;
  const pool = sortByEnergy(near.length > 0 ? near : open, input.energy).filter((t) => t.id !== own?.id);
  const picks: Task[] = own ? [own] : [];
  let used = own ? scaledEstimate(own.estimated_minutes, input.bias ?? null) : 0;
  for (const t of pool) {
    const m = scaledEstimate(t.estimated_minutes, input.bias ?? null);
    if (picks.length >= limit) break;
    if (picks.length === 0 || used + m <= input.minutes) {
      picks.push(t);
      used += m;
    }
  }
  return picks;
}
