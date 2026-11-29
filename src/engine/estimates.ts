import type { Task, TimeEntry } from '../types.ts';
import { median } from './insights.ts';
import { clamp } from './time.ts';

export const MIN_BIAS_SAMPLES = 5;

/**
 * Hệ số "thực tế so với ước lượng" của việc đã xong (trung vị, chống lệch do vài việc bất thường).
 * Hầu hết mọi người ước lượng thấp hơn thực tế; khi đã đủ mẫu, web nhân ước lượng mới với hệ số này.
 */
export function estimateBias(tasks: Task[], entries: TimeEntry[]): { ratio: number; samples: number } | null {
  const seconds = new Map<string, number>();
  for (const e of entries) if (e.task_id) seconds.set(e.task_id, (seconds.get(e.task_id) ?? 0) + e.duration_seconds);
  const ratios: number[] = [];
  for (const t of tasks) {
    if (t.status !== 'DONE' || !t.estimated_minutes || t.estimated_minutes <= 0) continue;
    const sec = seconds.get(t.id);
    if (!sec || sec < 60) continue;
    ratios.push(sec / 60 / t.estimated_minutes);
  }
  if (ratios.length < MIN_BIAS_SAMPLES) return null;
  return { ratio: clamp(Math.round(median(ratios) * 100) / 100, 0.5, 3), samples: ratios.length };
}

/** Ước lượng đã hiệu chỉnh, làm tròn 5 phút, tối thiểu 5 phút. */
export function scaledEstimate(minutes: number | null, bias: number | null, fallback = 25): number {
  const base = minutes ?? fallback;
  if (bias === null) return base;
  return Math.max(5, Math.round((base * bias) / 5) * 5);
}
