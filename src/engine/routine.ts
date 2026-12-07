import type { FixedBlock, Prefs } from '../types.ts';
import { ANCHOR_KINDS, NEEDS_LEAD } from './kinds.ts';
import { DAY_MIN } from './time.ts';

/**
 * Giờ sinh hoạt: những khoảng không được tính là giờ học dù chưa ai ghi vào lịch cố định.
 * Gồm dậy và vệ sinh buổi sáng, ăn trưa, về nhà nghỉ sau buổi học cuối, ăn tối.
 * Thuần hàm: chỉ suy ra từ lịch cố định của ngày và thiết lập, không lưu gì.
 */
export type RoutineKind = 'morning' | 'lunch' | 'dinner' | 'after';
export interface RoutineBlock {
  kind: RoutineKind;
  start: number;
  end: number;
  label: string;
}
export type RoutinePrefs = Pick<
  Prefs,
  'wake_min' | 'transition_min' | 'morning_min' | 'after_min' | 'lunch_start_min' | 'lunch_len_min' | 'dinner_start_min' | 'dinner_len_min'
>;

export const ROUTINE_LABEL: Record<RoutineKind, string> = {
  morning: 'Dậy, vệ sinh, ăn sáng',
  lunch: 'Ăn trưa, nghỉ',
  dinner: 'Ăn tối, nghỉ',
  after: 'Về nhà, nghỉ ngơi',
};

/** Khoảng nghỉ giữa hai buổi chính ngắn hơn mức này (phút) được hiểu là để ăn trưa và nghỉ. */
export const MEAL_GAP_MAX = 150;
const LUNCH = { lo: 630, hi: 870 }; // bữa trưa nằm trong 10:30 đến 14:30
const DINNER = { lo: 1020, hi: 1290 }; // bữa tối nằm trong 17:00 đến 21:30

interface Span {
  start: number;
  end: number;
}
const overlaps = (a: Span, b: Span): boolean => Math.min(a.end, b.end) > Math.max(a.start, b.start);

function mergeSpans(spans: Span[]): Span[] {
  const sorted = spans.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ start: s.start, end: s.end });
  }
  return out;
}

/** Phần của `s` không bị `busy` che. */
function subtract(s: Span, busy: Span[]): Span[] {
  let pieces: Span[] = [s];
  for (const b of busy) {
    const next: Span[] = [];
    for (const piece of pieces) {
      if (!overlaps(piece, b)) {
        next.push(piece);
        continue;
      }
      if (piece.start < b.start) next.push({ start: piece.start, end: b.start });
      if (piece.end > b.end) next.push({ start: b.end, end: piece.end });
    }
    pieces = next;
  }
  return pieces;
}

/** Tìm chỗ dài `len` gần `desired` nhất: đẩy về phía sau trước, không được thì lùi về phía trước. */
function place(desired: number, len: number, busy: Span[], lo: number, hi: number): Span | null {
  if (len <= 0 || hi - lo < len) return null;
  let t = Math.max(lo, desired);
  for (let g = 0; g < 24 && t + len <= hi; g++) {
    const cand = { start: t, end: t + len };
    const hit = busy.find((b) => overlaps(cand, b));
    if (!hit) return cand;
    t = hit.end;
  }
  t = Math.min(desired, hi - len);
  for (let g = 0; g < 24 && t >= lo; g++) {
    const cand = { start: t, end: t + len };
    const hit = [...busy].reverse().find((b) => overlaps(cand, b));
    if (!hit) return cand;
    t = hit.start - len;
  }
  return null;
}

export function routineBlocks(day: FixedBlock[], p: RoutinePrefs): RoutineBlock[] {
  const lead = (b: FixedBlock): number => (NEEDS_LEAD.has(b.kind) ? p.transition_min : 0);
  let busy = mergeSpans(day.map((b) => ({ start: Math.max(0, b.start_min - lead(b)), end: Math.min(DAY_MIN, b.end_min) })));
  const anchors = day.filter((b) => ANCHOR_KINDS.has(b.kind)).sort((a, b) => a.start_min - b.start_min);
  const out: RoutineBlock[] = [];

  const add = (kind: RoutineKind, s: Span): void => {
    for (const piece of subtract(s, busy)) {
      if (piece.end - piece.start >= 5) out.push({ kind, start: piece.start, end: piece.end, label: ROUTINE_LABEL[kind] });
    }
    busy = mergeSpans([...busy, s]);
  };

  // 1. Dậy và vệ sinh. Nếu đã phải đi học sớm thì thời gian chuẩn bị trước giờ học đã bao gồm việc này.
  if (p.morning_min > 0) add('morning', { start: p.wake_min, end: p.wake_min + p.morning_min });

  // 2. Khoảng nghỉ ngắn giữa hai buổi chính (giữa buổi sáng và buổi chiều): dành cho ăn trưa và nghỉ.
  let lunchDone = day.some((b) => b.kind === 'meal' && b.end_min > LUNCH.lo && b.start_min < LUNCH.hi);
  for (let i = 0; i + 1 < anchors.length; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    const gap = b.start_min - a.end_min;
    if (p.lunch_len_min > 0 && gap > 0 && gap <= MEAL_GAP_MAX && a.end_min >= 600 && b.start_min <= 900) {
      add('lunch', { start: a.end_min, end: Math.max(a.end_min, b.start_min - lead(b)) });
      lunchDone = true;
    }
  }

  // 3. Về nhà, nghỉ sau buổi chính cuối cùng trong ngày.
  if (p.after_min > 0 && anchors.length > 0) {
    const last = anchors.reduce((m, b) => (b.end_min > m.end_min ? b : m));
    add('after', { start: last.end_min, end: Math.min(DAY_MIN, last.end_min + p.after_min) });
  }

  // 4. Ăn trưa mặc định khi không có khoảng nghỉ giữa hai buổi và chưa ghi bữa trưa vào lịch cố định.
  if (!lunchDone && p.lunch_len_min > 0) {
    const s = place(p.lunch_start_min, p.lunch_len_min, busy, LUNCH.lo, LUNCH.hi);
    if (s) add('lunch', s);
  }

  // 5. Ăn tối mặc định.
  const dinnerCovered = day.some((b) => b.kind === 'meal' && b.end_min > DINNER.lo && b.start_min < DINNER.hi);
  if (!dinnerCovered && p.dinner_len_min > 0) {
    const s = place(p.dinner_start_min, p.dinner_len_min, busy, DINNER.lo, DINNER.hi);
    if (s) add('dinner', s);
  }

  return out.sort((a, b) => a.start - b.start);
}
