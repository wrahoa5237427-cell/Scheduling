// Tính toán cho tính năng đếm ngược. Thuần hàm, không phụ thuộc React, chạy được trong test của Node.
import type { Countdown, TimeEntry } from '../types.ts';
import { daysBetween, toISODate } from './dates.ts';

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

export interface Remaining {
  reached: boolean; // đã tới hoặc qua mốc hạn
  totalMs: number; // độ lớn khoảng cách tới mốc, luôn >= 0
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Khoảng cách giữa thời điểm hiện tại và mốc hạn, tách thành ngày, giờ, phút, giây. Dữ liệu hỏng coi như đã tới hạn. */
export function remaining(dueISO: string, nowMs: number): Remaining {
  const due = Date.parse(dueISO);
  const diff = Number.isNaN(due) ? 0 : due - nowMs;
  const total = Math.abs(diff);
  return {
    reached: diff <= 0,
    totalMs: total,
    days: Math.floor(total / DAY),
    hours: Math.floor((total % DAY) / HOUR),
    minutes: Math.floor((total % HOUR) / MIN),
    seconds: Math.floor((total % MIN) / 1000),
  };
}

/** Số ngày lịch (giờ local) từ hôm nay tới ngày của mốc: 0 là hôm nay, 1 là ngày mai, âm là đã qua. */
export function calendarDaysLeft(dueISO: string, now: Date): number {
  const due = new Date(dueISO);
  if (Number.isNaN(due.getTime())) return 0;
  return daysBetween(toISODate(now), toISODate(due));
}

/** Phần quãng đường đã đi, từ lúc tạo mốc tới hạn, trong khoảng 0 đến 1. */
export function elapsedFraction(createdISO: string, dueISO: string, nowMs: number): number {
  const start = Date.parse(createdISO);
  const end = Date.parse(dueISO);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  if (end <= start) return nowMs >= end ? 1 : 0;
  return Math.min(1, Math.max(0, (nowMs - start) / (end - start)));
}

/** "23 ngày 4 giờ", "5 giờ 12 phút", "12 phút" hoặc "dưới 1 phút". Có withSeconds thì phút cuối cùng hiện cả giây. */
export function formatRemaining(r: Remaining, withSeconds = false): string {
  if (r.days > 0) return r.hours > 0 ? `${r.days} ngày ${r.hours} giờ` : `${r.days} ngày`;
  if (r.hours > 0) return r.minutes > 0 ? `${r.hours} giờ ${r.minutes} phút` : `${r.hours} giờ`;
  if (r.minutes > 0) return withSeconds ? `${r.minutes} phút ${r.seconds} giây` : `${r.minutes} phút`;
  return withSeconds ? `${r.seconds} giây` : 'dưới 1 phút';
}

export interface Headline {
  big: string; // chữ lớn: số ngày hoặc "Hôm nay"
  unit: string; // chữ nhỏ đi kèm
  near: boolean; // còn không quá 3 ngày lịch và chưa tới hạn
}

/** Dòng lớn của thẻ: tính theo ngày lịch cho dễ hình dung; giờ phút chính xác nằm ở dòng nhỏ bên dưới. */
export function headline(daysLeft: number, reached: boolean): Headline {
  if (reached) {
    const ago = Math.max(0, -daysLeft);
    return { big: ago === 0 ? 'Đã đến hạn' : `Đã qua ${ago} ngày`, unit: '', near: false };
  }
  if (daysLeft <= 0) return { big: 'Hôm nay', unit: '', near: true };
  return { big: String(daysLeft), unit: 'ngày nữa', near: daysLeft <= 3 };
}

/** Ghép ngày (YYYY-MM-DD) và giờ (HH:MM) theo giờ local thành mốc ISO. Trả null nếu không hợp lệ. */
export function dueFromParts(dateISO: string, timeHHMM: string): string | null {
  const [y, m, d] = dateISO.split('-').map(Number);
  const [hh, mm] = timeHHMM.split(':').map(Number);
  if (![y, m, d, hh, mm].every(Number.isFinite)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  // Ngày không có thật (30/02) hoặc năm quá nhỏ sẽ bị JS tự đổi sang ngày khác: từ chối.
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt.toISOString();
}

/** Tách mốc ISO thành ngày và giờ local để điền vào form. */
export function partsFromDue(dueISO: string): { date: string; time: string } {
  const d = new Date(dueISO);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: toISODate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** Mốc chưa xong xếp theo hạn gần nhất; mốc đã xong xuống cuối, mốc vừa xong đứng trước. */
export function sortCountdowns(list: Countdown[]): Countdown[] {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const d = Date.parse(a.due_at) - Date.parse(b.due_at);
    return a.done ? -d : d;
  });
}

/** Tổng số giây đã học cho một lĩnh vực, tính các phiên bắt đầu từ sinceMs trở đi. */
export function studiedSeconds(
  entries: readonly Pick<TimeEntry, 'area_id' | 'started_at' | 'duration_seconds'>[],
  areaId: string,
  sinceMs: number,
): number {
  let total = 0;
  for (const e of entries) {
    if (e.area_id === areaId && Date.parse(e.started_at) >= sinceMs) total += e.duration_seconds;
  }
  return total;
}
