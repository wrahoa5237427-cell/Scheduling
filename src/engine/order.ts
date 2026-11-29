import type { Energy, Task } from '../types.ts';
import { compareOpen, PRIORITY_RANK } from '../lib/stats.ts';

export const DEFAULT_TASK_MIN = 25;
const est = (t: Task): number => t.estimated_minutes ?? DEFAULT_TASK_MIN;

/** Mệt: việc ngắn và nhẹ lên đầu. Tỉnh: việc ưu tiên cao và dài lên đầu. Vừa: theo hạn rồi ưu tiên. */
export function sortByEnergy(tasks: Task[], energy: Energy | null): Task[] {
  const copy = [...tasks];
  if (energy === 'tired') return copy.sort((a, b) => est(a) - est(b) || compareOpen(a, b));
  if (energy === 'alert') {
    return copy.sort(
      (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || est(b) - est(a) || compareOpen(a, b),
    );
  }
  return copy.sort(compareOpen);
}
