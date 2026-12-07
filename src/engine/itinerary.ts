import type { AreaId, FixedBlock, FixedKind, PlanBlock, Prefs } from '../types.ts';
import type { BlockState } from './blocks.ts';
import { safePrefs } from './guard.ts';
import { routineBlocks } from './routine.ts';
import { DAY_MIN } from './time.ts';
import { blocksForDate, leadTime } from './windows.ts';

/**
 * Lịch trình trong ngày: cả ngày xếp thành một danh sách theo giờ, từ lúc dậy đến lúc đi ngủ.
 * Gồm việc cố định, thời gian chuẩn bị, giờ sinh hoạt (ăn, nghỉ), khối học (kèm tên việc) và các khoảng trống.
 * Nhờ vậy người học thấy rõ giờ nào làm gì và giờ nào thật sự được tính là giờ học.
 */
export type ItineraryKind = 'life' | 'fixed' | 'lead' | 'study' | 'free';
export type ItineraryState = 'past' | 'now' | 'upcoming' | 'done';

export interface ItineraryItem {
  key: string;
  kind: ItineraryKind;
  start: number;
  end: number;
  label: string;
  area_id?: AreaId;
  task_id?: string | null;
  blockId?: string;
  state: ItineraryState;
}

export interface Itinerary {
  items: ItineraryItem[];
  studyMin: number; // tổng phút khối học trong ngày
  fixedMin: number; // phút việc cố định
  lifeMin: number; // phút sinh hoạt và chuẩn bị
  freeMin: number; // phút còn trống, chưa gán gì, trong khung từ lúc dậy đến giờ học muộn nhất
}

const KIND_LABEL: Record<FixedKind, string> = {
  school: 'Học ở trường',
  class: 'Đi lớp',
  work: 'Đi làm',
  sleep: 'Ngủ',
  meal: 'Ăn uống',
  chore: 'Việc nhà',
  commute: 'Đi lại',
  other: 'Việc cố định',
};

const MIN_GAP = 15; // khoảng trống ngắn hơn mức này (giờ nghỉ giữa các khối) không cần liệt kê

export function buildItinerary(i: {
  day: string;
  fixed: FixedBlock[];
  plan: readonly PlanBlock[];
  states: ReadonlyMap<string, BlockState>;
  prefs: Prefs;
  nowMin: number | null; // null: không phải hôm nay
  areaName: (id: AreaId) => string;
}): Itinerary {
  const prefs = safePrefs(i.prefs);
  const fixedToday = blocksForDate(i.fixed, i.day);
  const items: ItineraryItem[] = [];
  const timeState = (start: number, end: number): ItineraryState => {
    if (i.nowMin === null) return 'upcoming';
    if (end <= i.nowMin) return 'past';
    return start <= i.nowMin ? 'now' : 'upcoming';
  };

  for (const b of fixedToday) {
    const label = b.title.trim() || KIND_LABEL[b.kind];
    items.push({ key: `f:${b.id}`, kind: 'fixed', start: b.start_min, end: Math.min(DAY_MIN, b.end_min), label, state: timeState(b.start_min, b.end_min) });
    const lead = leadTime(b.kind, prefs);
    if (lead > 0 && b.start_min - lead >= 0) {
      items.push({ key: `l:${b.id}`, kind: 'lead', start: b.start_min - lead, end: b.start_min, label: 'Chuẩn bị, đi lại', state: timeState(b.start_min - lead, b.start_min) });
    }
  }
  for (const r of routineBlocks(fixedToday, prefs)) {
    items.push({ key: `r:${r.kind}:${r.start}`, kind: 'life', start: r.start, end: r.end, label: r.label, state: timeState(r.start, r.end) });
  }
  if (prefs.bed_min > prefs.sleep_min) {
    items.push({
      key: 'r:winddown',
      kind: 'life',
      start: prefs.sleep_min,
      end: Math.min(DAY_MIN, prefs.bed_min),
      label: 'Hạ nhịp, chuẩn bị đi ngủ',
      state: timeState(prefs.sleep_min, prefs.bed_min),
    });
  }
  for (const b of i.plan) {
    if (b.day !== i.day) continue;
    const st = i.states.get(b.id);
    if (st === 'skipped') continue;
    const state: ItineraryState = st === 'done' ? 'done' : st === 'now' ? 'now' : st === 'past' ? 'past' : 'upcoming';
    items.push({
      key: `p:${b.id}`,
      kind: 'study',
      start: b.start_min,
      end: b.end_min,
      label: b.title?.trim() || i.areaName(b.area_id),
      area_id: b.area_id,
      task_id: b.task_id,
      blockId: b.id,
      state,
    });
  }

  // Khoảng trống: phần của khung từ lúc dậy đến giờ học muộn nhất mà chưa có gì chiếm.
  const gaps: ItineraryItem[] = [];
  let cursor = prefs.wake_min;
  for (const s of [...items].sort((x, y) => x.start - y.start)) {
    const end = Math.min(s.start, prefs.sleep_min);
    if (end - cursor >= MIN_GAP) gaps.push(gap(cursor, end, timeState));
    cursor = Math.max(cursor, s.end);
  }
  if (prefs.sleep_min - cursor >= MIN_GAP) gaps.push(gap(cursor, prefs.sleep_min, timeState));

  const all = [...items, ...gaps].sort((a, b) => a.start - b.start || a.end - b.end);
  // Khoảng trống ngắn nằm giữa hai khối học là giờ giải lao đã chừa sẵn, không phải thời gian bỏ phí.
  all.forEach((x, i) => {
    if (x.kind === 'free' && x.end - x.start <= 30 && all[i - 1]?.kind === 'study' && all[i + 1]?.kind === 'study') x.label = 'Nghỉ giải lao';
  });
  const sum = (k: ItineraryKind): number => all.filter((x) => x.kind === k).reduce((s, x) => s + (x.end - x.start), 0);
  return {
    items: all,
    studyMin: sum('study'),
    fixedMin: sum('fixed'),
    lifeMin: sum('life') + sum('lead'),
    freeMin: sum('free'),
  };
}

function gap(start: number, end: number, timeState: (s: number, e: number) => ItineraryState): ItineraryItem {
  return { key: `g:${start}`, kind: 'free', start, end, label: 'Trống', state: timeState(start, end) };
}
