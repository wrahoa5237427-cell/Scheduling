import { addDays, parseISODate, weekStartISO } from '../lib/dates.ts';

export interface WeekRhythm {
  weekStart: string;
  daysStudied: number;
  target: number;
  restDays: number;
  partial: boolean; // tuần hiện tại chưa kết thúc
}

/**
 * Nhịp tuần thay cho việc đếm ngày liên tiếp: mỗi tuần đếm số ngày có học so với mục tiêu số ngày.
 * Một tuần kém không xóa các tuần tốt; ngày nghỉ có chủ đích hạ mục tiêu thay vì bị tính là bỏ.
 */
export function weeklyRhythm(
  minutesByDay: Record<string, number>,
  restDays: ReadonlySet<string>,
  today: string,
  weeks: number,
  targetDays: number,
  minStudyMin = 10,
): WeekRhythm[] {
  const current = weekStartISO(parseISODate(today));
  const out: WeekRhythm[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(current, -7 * i);
    let studied = 0;
    let rest = 0;
    for (let d = 0; d < 7; d++) {
      const day = addDays(weekStart, d);
      if ((minutesByDay[day] ?? 0) >= minStudyMin) studied += 1;
      if (restDays.has(day)) rest += 1;
    }
    out.push({
      weekStart,
      daysStudied: studied,
      target: Math.max(0, Math.min(targetDays, 7 - rest)),
      restDays: rest,
      partial: i === 0,
    });
  }
  return out;
}
