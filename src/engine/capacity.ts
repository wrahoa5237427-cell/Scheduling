import type { AreaId, FixedBlock, PlanBlock, Prefs } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { clamp, floorTo } from './time.ts';
import { breakFor, packWindow, studyWindows } from './windows.ts';
import type { Win } from './windows.ts';

/** Một khối học do engine đề xuất. `task_id` và `title` có khi khối được xếp cho một việc cụ thể. */
export interface PlannedBlock {
  day: string;
  start_min: number;
  end_min: number;
  area_id: AreaId;
  task_id?: string | null;
  title?: string | null;
}

export interface Slot extends Win {
  taken: boolean;
  area?: AreaId;
  cursor: number; // chỗ trống tiếp theo trong khe, dùng khi xếp nhiều việc nối tiếp trong cùng một khe
}

export interface DayWork {
  day: string;
  slots: Slot[];
  slotMin: number; // tổng phút học được sau khi trừ giờ nghỉ
  budget: number; // sau khi chừa dự phòng và áp trần ngày
  keptMin: number; // phút của các khối được giữ nguyên trong ngày
  used: number;
  placed: PlannedBlock[];
}

/**
 * Dựng sức chứa từng ngày trong [fromDay, endDay]: bỏ ngày nghỉ, trừ việc cố định, giờ sinh hoạt và các khối được giữ
 * (kèm giờ nghỉ sau khối), chia phần còn lại thành các khe học. Dùng chung cho xếp theo việc và xếp theo mục tiêu tuần.
 * `prefs` phải đã qua `safePrefs`.
 */
export function buildDays(o: {
  fromDay: string;
  endDay: string;
  nowMin?: number;
  fixed: FixedBlock[];
  keep: readonly PlanBlock[];
  restDays: ReadonlySet<string>;
  prefs: Prefs;
}): DayWork[] {
  const prefs = o.prefs;
  const keepRatio = 1 - clamp(prefs.buffer_pct, 0, 60) / 100;
  const out: DayWork[] = [];
  let day = o.fromDay;
  for (let i = 0; i < 60 && day <= o.endDay; i++, day = addDays(day, 1)) {
    if (o.restDays.has(day)) continue;
    const kept = o.keep.filter((b) => b.day === day && b.status !== 'skipped');
    const extra: Win[] = kept.map((k) => ({ start: k.start_min, end: Math.min(1440, k.end_min + breakFor(k.end_min - k.start_min)) }));
    const wins = studyWindows(o.fixed, day, prefs, day === o.fromDay ? o.nowMin : undefined, extra);
    const slots: Slot[] = wins.flatMap((w) => packWindow(w, prefs)).map((s) => ({ ...s, taken: false, cursor: s.start }));
    const slotMin = slots.reduce((s, w) => s + (w.end - w.start), 0);
    const keptMin = kept.reduce((s, k) => s + (k.end_min - k.start_min), 0);
    const budget = Math.min(floorTo(slotMin * keepRatio), Math.max(0, prefs.day_cap_min - keptMin));
    out.push({ day, slots, slotMin, budget, keptMin, used: 0, placed: [] });
  }
  return out;
}
