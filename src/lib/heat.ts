import type { TimeEntry } from '../types.ts';
import { addDays, toISODate } from './dates.ts';

/**
 * Biểu đồ nhiệt: mỗi ô là số phút học thật trong một giờ của một ngày.
 * "Học thật" = thời lượng phiên trừ thời gian rời tab. Phiên chạy qua nhiều giờ (hoặc qua nửa đêm)
 * được chia theo thời gian thật, nên ô nào cũng không vượt quá 60 phút.
 */
export type HeatEntry = Pick<TimeEntry, 'started_at' | 'ended_at' | 'duration_seconds' | 'away_seconds'>;

export interface HeatWeek {
  days: string[]; // 7 ngày ISO, từ thứ Hai
  hours: number[]; // các giờ hiển thị, liền nhau
  cells: number[][]; // cells[ngày][chỉ số trong hours] = phút học thật
  dayTotals: number[]; // phút học thật của từng ngày
  total: number;
  activeDays: number; // số ngày có ít nhất ACTIVE_MIN phút học thật
  bestWindow: { from: number; to: number; minutes: number } | null; // hai giờ liền nhau học nhiều nhất
}

/** Ngày có ít nhất chừng này phút học thật thì tính là "có học". */
export const ACTIVE_MIN = 10;

/** Mức màu của một ô, từ 0 (chưa học) đến 4 (học gần trọn giờ). */
export function heatLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes < 1) return 0;
  if (minutes < 10) return 1;
  if (minutes < 25) return 2;
  if (minutes < 45) return 3;
  return 4;
}

export function buildHeat(entries: readonly HeatEntry[], weekStart: string, range: { from?: number; to?: number } = {}): HeatWeek {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const grid: number[][] = days.map(() => new Array<number>(24).fill(0));

  for (const e of entries) {
    const start = Date.parse(e.started_at);
    const end = Date.parse(e.ended_at);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const focused = Math.max(0, e.duration_seconds - (e.away_seconds ?? 0)) * 1000;
    const ratio = Math.min(1, focused / (end - start));
    if (ratio <= 0) continue;
    let cursor = start;
    while (cursor < end) {
      const d = new Date(cursor);
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1, 0, 0, 0).getTime();
      if (next <= cursor) break; // phòng trường hợp đổi giờ làm mốc giờ kế tiếp không tiến lên
      const sliceEnd = Math.min(end, next);
      const dayIdx = days.indexOf(toISODate(d));
      if (dayIdx >= 0) grid[dayIdx][d.getHours()] += ((sliceEnd - cursor) * ratio) / 60000;
      cursor = sliceEnd;
    }
  }

  // Hai phiên chồng lên nhau (ví dụ học trên hai thiết bị) không được làm một giờ có hơn 60 phút.
  for (const row of grid) for (let h = 0; h < 24; h++) row[h] = Math.min(60, row[h]);

  let first = 24;
  let last = -1;
  for (const row of grid) {
    row.forEach((m, h) => {
      if (m >= 0.5) {
        first = Math.min(first, h);
        last = Math.max(last, h);
      }
    });
  }
  const from = Math.max(0, Math.min(range.from ?? 6, first));
  const to = Math.min(23, Math.max(range.to ?? 22, last, from));
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);

  const dayTotals = grid.map((row) => Math.round(row.reduce((s, m) => s + m, 0)));
  let best = 0;
  let bestFrom = -1;
  for (let h = 0; h < 23; h++) {
    const sum = grid.reduce((s, row) => s + row[h] + row[h + 1], 0);
    if (sum > best) {
      best = sum;
      bestFrom = h;
    }
  }
  return {
    days,
    hours,
    cells: grid.map((row) => hours.map((h) => Math.round(row[h]))),
    dayTotals,
    total: Math.round(grid.reduce((s, row) => s + row.reduce((a, m) => a + m, 0), 0)),
    activeDays: dayTotals.filter((m) => m >= ACTIVE_MIN).length,
    bestWindow: best >= 20 ? { from: bestFrom, to: bestFrom + 2, minutes: Math.round(best) } : null,
  };
}
