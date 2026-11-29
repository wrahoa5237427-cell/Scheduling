import type { PlanBlock, TimeEntry } from '../types.ts';
import { toISODate } from '../lib/dates.ts';
import { minutesOfDay } from './time.ts';

export type BlockState = 'done' | 'skipped' | 'now' | 'upcoming' | 'past';
/** Một khối coi là đã học nếu các phiên cùng lĩnh vực phủ ít nhất nửa thời lượng của khối. */
export const COVER_RATIO = 0.5;

/** Số phút các phiên học (cùng lĩnh vực, cùng ngày) trùng với khung giờ của khối. */
export function coveredMinutes(b: PlanBlock, entries: TimeEntry[]): number {
  let total = 0;
  for (const e of entries) {
    if (e.area_id !== b.area_id) continue;
    const s = new Date(e.started_at);
    if (Number.isNaN(s.getTime()) || toISODate(s) !== b.day) continue;
    const start = minutesOfDay(s);
    const wall = (new Date(e.ended_at).getTime() - s.getTime()) / 60000;
    const dur = Math.min(24 * 60, wall > 0 ? wall : e.duration_seconds / 60);
    const end = Math.min(1440, start + dur);
    const overlap = Math.min(end, b.end_min) - Math.max(start, b.start_min);
    if (overlap > 0) total += overlap;
  }
  return total;
}

/**
 * Trạng thái hiển thị của từng khối, suy ra từ dữ liệu thật: khối bị bỏ qua, đã học (kể cả khi học tự do đúng giờ
 * mà không bấm bắt đầu từ khối), đang diễn ra, sắp tới, hoặc đã qua mà chưa học. Khối đã qua chỉ được làm mờ, không trách.
 */
export function blockStates(
  plan: PlanBlock[],
  entries: TimeEntry[],
  today: string,
  nowMin: number,
): Map<string, BlockState> {
  const out = new Map<string, BlockState>();
  for (const b of plan) {
    if (b.status === 'skipped') {
      out.set(b.id, 'skipped');
    } else if (b.status === 'done' || coveredMinutes(b, entries) >= (b.end_min - b.start_min) * COVER_RATIO) {
      out.set(b.id, 'done');
    } else if (b.day < today || (b.day === today && b.end_min <= nowMin)) {
      out.set(b.id, 'past');
    } else if (b.day === today && b.start_min <= nowMin) {
      out.set(b.id, 'now');
    } else {
      out.set(b.id, 'upcoming');
    }
  }
  return out;
}
