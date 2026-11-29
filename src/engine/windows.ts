import type { FixedBlock, FixedKind, Prefs } from '../types.ts';
import { DAY_MIN, isoWeekday } from './time.ts';

export interface Win {
  start: number;
  end: number;
}

/** Các việc cố định áp dụng cho ngày `iso` (lặp theo thứ hoặc đúng ngày). */
export function blocksForDate(blocks: FixedBlock[], iso: string): FixedBlock[] {
  const wd = isoWeekday(iso);
  return blocks.filter((b) => (b.on_date !== null ? b.on_date === iso : b.weekday === wd));
}

const NEEDS_LEAD: ReadonlySet<FixedKind> = new Set<FixedKind>(['school', 'class', 'work', 'commute']);
/** Thời gian chuẩn bị và đi lại trước khi bắt đầu việc cố định. */
export function leadTime(kind: FixedKind, prefs: Pick<Prefs, 'transition_min'>): number {
  return NEEDS_LEAD.has(kind) ? prefs.transition_min : 0;
}

export function mergeWins(ws: Win[]): Win[] {
  const sorted = [...ws].sort((a, b) => a.start - b.start);
  const out: Win[] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
    else out.push({ start: w.start, end: w.end });
  }
  return out;
}

type WindowPrefs = Pick<Prefs, 'wake_min' | 'sleep_min' | 'transition_min' | 'min_block'>;

/**
 * Khoảng trống thật của một ngày: từ lúc thức dậy đến giờ muộn nhất còn học,
 * trừ việc cố định (kèm thời gian chuẩn bị), bỏ các khoảng ngắn hơn min_block.
 */
export function freeWindows(blocks: FixedBlock[], iso: string, prefs: WindowPrefs, fromMin?: number): Win[] {
  const busy = mergeWins(
    blocksForDate(blocks, iso).map((b) => ({
      start: Math.max(0, b.start_min - leadTime(b.kind, prefs)),
      end: Math.min(DAY_MIN, b.end_min),
    })),
  );
  const lo = Math.max(prefs.wake_min, fromMin ?? 0);
  const hi = Math.min(prefs.sleep_min, DAY_MIN);
  const out: Win[] = [];
  let cursor = lo;
  for (const w of busy) {
    if (w.end <= cursor) continue;
    if (w.start > cursor) {
      const end = Math.min(w.start, hi);
      if (end - cursor >= prefs.min_block) out.push({ start: cursor, end });
    }
    cursor = Math.max(cursor, w.end);
    if (cursor >= hi) break;
  }
  if (hi - cursor >= prefs.min_block) out.push({ start: cursor, end: hi });
  return out;
}

/** Nghỉ sau một khối học: khối dài thì nghỉ dài hơn. */
export function breakFor(len: number): number {
  return len >= 40 ? 10 : len >= 25 ? 5 : 3;
}

type PackPrefs = Pick<Prefs, 'min_block' | 'max_block'>;

function nextLen(remain: number, p: PackPrefs): number {
  if (remain <= p.max_block) return remain;
  for (let len = p.max_block; len >= p.min_block; len -= 5) {
    if (remain - len - breakFor(len) >= p.min_block) return len;
  }
  return p.max_block;
}

/** Chia một khoảng trống thành các khối học xen kẽ giờ nghỉ. */
export function packWindow(win: Win, prefs: PackPrefs): Win[] {
  const min = Math.max(5, prefs.min_block);
  const p: PackPrefs = { min_block: min, max_block: Math.max(min, prefs.max_block) };
  const slots: Win[] = [];
  let t = win.start;
  while (win.end - t >= p.min_block) {
    const len = nextLen(win.end - t, p);
    slots.push({ start: t, end: t + len });
    t += len + breakFor(len);
  }
  return slots;
}
