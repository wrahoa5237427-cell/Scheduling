import { parseISODate } from '../lib/dates.ts';

export const DAY_MIN = 1440;
const pad = (n: number) => String(n).padStart(2, '0');

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}
export function ceilTo(m: number, step = 5): number {
  return Math.ceil(m / step) * step;
}
export function floorTo(m: number, step = 5): number {
  return Math.floor(m / step) * step;
}
export function roundTo(m: number, step = 5): number {
  return Math.round(m / step) * step;
}

/** 450 -> "07:30". */
export function fmtMin(m: number): string {
  const v = clamp(Math.round(m), 0, DAY_MIN);
  return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
}
/** "07:30" -> 450. Trả null nếu không hợp lệ. */
export function parseHHMM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 24 || mm > 59 || (h === 24 && mm > 0)) return null;
  return h * 60 + mm;
}
/** Thứ trong tuần theo ISO: 1 = thứ Hai ... 7 = Chủ nhật. */
export function isoWeekday(iso: string): number {
  const d = parseISODate(iso).getDay();
  return d === 0 ? 7 : d;
}
export function minutesOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

export type Part = 'morning' | 'afternoon' | 'evening';
export function partOf(startMin: number): Part {
  if (startMin < 720) return 'morning';
  if (startMin < 1080) return 'afternoon';
  return 'evening';
}
export function partLabel(p: Part): string {
  return p === 'morning' ? 'Sáng' : p === 'afternoon' ? 'Chiều' : 'Tối';
}

/** 150 -> "2 giờ 30 phút", 45 -> "45 phút", 60 -> "1 giờ". */
export function spanText(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} phút`;
  return r === 0 ? `${h} giờ` : `${h} giờ ${r} phút`;
}
