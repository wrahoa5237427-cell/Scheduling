import type { AreaId, DayPart, FixedBlock, PlanBlock, Prefs } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { ceilTo, clamp, floorTo, partOf } from './time.ts';
import { safePrefs } from './guard.ts';
import { freeWindows, packWindow } from './windows.ts';
import type { Win } from './windows.ts';

/**
 * Xếp mục tiêu tuần vào khoảng trống thật của từng ngày.
 *
 * Nguyên tắc (chi tiết và bằng chứng ở docs/ENGINE.md):
 *  - Chia mỗi lĩnh vực thành nhiều khối vừa phải rải đều qua các ngày (học rải, không dồn).
 *  - Luôn chừa dự phòng (buffer_pct) và có giờ nghỉ giữa các khối.
 *  - Xen kẽ lĩnh vực trong cùng ngày khi có thể.
 *  - Khi thiếu chỗ: lĩnh vực ưu tiên cao được giữ trước, phần thiếu được báo thẳng, không âm thầm nhồi.
 */
export interface PlanArea {
  id: AreaId;
  kind: 'target' | 'limit';
  weight: number;
  preferred_part: DayPart;
}

export interface PlanInput {
  weekStart: string;
  fromDay: string; // ngày đầu tiên được xếp (hôm nay hoặc muộn hơn)
  nowMin?: number; // với fromDay: không xếp trước giờ này
  areas: PlanArea[];
  targets: Record<AreaId, number>; // phút cả tuần
  done: Record<AreaId, number>; // phút đã học trong tuần
  keep: PlanBlock[]; // khối khóa/thủ công/đã xong được giữ nguyên
  fixed: FixedBlock[];
  restDays: ReadonlySet<string>;
  prefs: Prefs;
  yieldFactor?: number; // 0.5 - 1: tỷ lệ thời gian dự định thực sự học được
}

export interface PlannedBlock {
  day: string;
  start_min: number;
  end_min: number;
  area_id: AreaId;
}
export interface DayCapacity {
  day: string;
  slotMin: number; // tổng phút học được sau khi trừ giờ nghỉ
  budgetMin: number; // sau khi chừa dự phòng và áp trần ngày
}
export interface PlanResult {
  blocks: PlannedBlock[];
  planned: Record<AreaId, number>;
  shortfall: Record<AreaId, number>; // phút mục tiêu chưa xếp được
  needMin: number;
  capacityMin: number;
  slackMin: number;
  days: DayCapacity[];
}

interface Slot extends Win {
  taken: boolean;
  area?: AreaId;
}
interface DayWork {
  day: string;
  slots: Slot[];
  slotMin: number;
  budget: number;
  used: number;
  placed: PlannedBlock[];
}
interface Demand {
  area: PlanArea;
  len: number;
  dayIdx: number;
}

/** Chia `total` phút thành n khối (bội của 5 phút khi có thể), mỗi khối trong [min, max]. */
export function splitMinutes(total: number, n: number, min: number, max: number): number[] {
  const R = ceilTo(Math.max(0, total));
  const base = clamp(floorTo(R / n), min, max);
  const out: number[] = new Array<number>(n).fill(base);
  let left = R - base * n;
  for (let i = 0; left >= 5 && i < n * 12; i++) {
    const k = i % n;
    if (out[k] + 5 <= max) {
      out[k] += 5;
      left -= 5;
    }
  }
  return out;
}

function dayForQuantile(q: number, cum: number[], total: number): number {
  const target = q * total;
  for (let j = 0; j < cum.length; j++) if (cum[j] >= target) return j;
  return cum.length - 1;
}

function bestSlot(day: DayWork, area: PlanArea, len: number, prefs: Prefs): Slot | null {
  let best: Slot | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < day.slots.length; i++) {
    const s = day.slots[i];
    if (s.taken) continue;
    const slen = s.end - s.start;
    if (slen < prefs.min_block || slen < len * 0.75) continue;
    const part = partOf(s.start);
    let score = 0;
    if (area.preferred_part !== 'any' && part === area.preferred_part) score += 50;
    if (prefs.best_part !== 'any' && part === prefs.best_part) score += area.weight * 15;
    const prev = day.slots[i - 1];
    const next = day.slots[i + 1];
    if (prev && prev.taken && prev.area === area.id) score -= 40;
    if (next && next.taken && next.area === area.id) score -= 40;
    score -= Math.abs(slen - len) * 0.5;
    score -= s.start / 200;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** Thử đặt một khối vào ngày mong muốn rồi lan sang các ngày gần đó. Trả về số phút đã đặt (0 = không được). */
function tryPlace(days: DayWork[], dem: Demand, prefs: Prefs, order?: number[]): number {
  const tryOrder: number[] = order ?? [dem.dayIdx];
  if (!order) {
    for (let k = 1; k < days.length; k++) {
      if (dem.dayIdx + k < days.length) tryOrder.push(dem.dayIdx + k);
      if (dem.dayIdx - k >= 0) tryOrder.push(dem.dayIdx - k);
    }
  }
  for (const idx of tryOrder) {
    const day = days[idx];
    const want = Math.min(dem.len, floorTo(day.budget - day.used));
    if (want < prefs.min_block) continue;
    const slot = bestSlot(day, dem.area, want, prefs);
    if (!slot) continue;
    const len = Math.min(want, slot.end - slot.start);
    day.placed.push({ day: day.day, start_min: slot.start, end_min: slot.start + len, area_id: dem.area.id });
    slot.taken = true;
    slot.area = dem.area.id;
    day.used += len;
    return len;
  }
  return 0;
}

export function planWeek(input: PlanInput): PlanResult {
  const prefs = safePrefs(input.prefs);
  const yieldF = clamp(input.yieldFactor ?? 1, 0.5, 1);
  const keepRatio = 1 - clamp(prefs.buffer_pct, 0, 60) / 100;

  const keepByDay = new Map<string, PlanBlock[]>();
  const covered: Record<AreaId, number> = {};
  for (const b of input.keep) {
    if (b.status === 'skipped') continue;
    const list = keepByDay.get(b.day);
    if (list) list.push(b);
    else keepByDay.set(b.day, [b]);
    if (b.status === 'planned' && b.day >= input.fromDay) {
      covered[b.area_id] = (covered[b.area_id] ?? 0) + (b.end_min - b.start_min);
    }
  }

  const days: DayWork[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(input.weekStart, i);
    if (day < input.fromDay || input.restDays.has(day)) continue;
    const kept = keepByDay.get(day) ?? [];
    const pseudo: FixedBlock[] = kept.map((k) => ({
      id: k.id,
      title: '',
      kind: 'other',
      weekday: null,
      on_date: day,
      start_min: k.start_min,
      end_min: k.end_min,
    }));
    const wins = freeWindows(
      [...input.fixed, ...pseudo],
      day,
      prefs,
      day === input.fromDay ? input.nowMin : undefined,
    );
    const slots: Slot[] = wins.flatMap((w) => packWindow(w, prefs)).map((s) => ({ ...s, taken: false }));
    const slotMin = slots.reduce((s, w) => s + (w.end - w.start), 0);
    const keptMin = kept.reduce((s, k) => s + (k.end_min - k.start_min), 0);
    const budget = Math.min(floorTo(slotMin * keepRatio), Math.max(0, prefs.day_cap_min - keptMin));
    days.push({ day, slots, slotMin, budget, used: 0, placed: [] });
  }

  const targets = input.areas.filter((a) => a.kind === 'target' && (input.targets[a.id] ?? 0) > 0);
  const remaining: Record<AreaId, number> = {};
  for (const a of targets) {
    const raw = (input.targets[a.id] ?? 0) - (input.done[a.id] ?? 0) - (covered[a.id] ?? 0);
    remaining[a.id] = raw > 0 ? Math.ceil(raw / yieldF) : 0;
  }

  const cum: number[] = [];
  let total = 0;
  for (const d of days) {
    total += d.budget;
    cum.push(total);
  }

  const preferred = clamp(ceilTo(prefs.focus_min), prefs.min_block, prefs.max_block);
  const queues = new Map<AreaId, Demand[]>();
  for (const a of targets) {
    const R = remaining[a.id];
    if (R <= 0 || days.length === 0 || total === 0) continue;
    let n = Math.max(1, Math.round(R / preferred));
    if (R / n > prefs.max_block) n = Math.ceil(R / prefs.max_block);
    const lens = splitMinutes(R, n, prefs.min_block, prefs.max_block);
    queues.set(
      a.id,
      lens.map((len, i) => ({ area: a, len, dayIdx: dayForQuantile((i + 0.5) / n, cum, total) })),
    );
  }

  // Ưu tiên nghiêm ngặt theo weight; trong cùng weight thì luân phiên để không lĩnh vực nào nuốt hết chỗ.
  const weights = [...new Set(targets.map((a) => a.weight))].sort((x, y) => y - x);
  const got: Record<AreaId, number> = {};
  for (const w of weights) {
    const group = targets.filter((a) => a.weight === w).map((a) => ({ list: queues.get(a.id) ?? [], i: 0 }));
    while (group.some((g) => g.i < g.list.length)) {
      for (const g of group) {
        if (g.i < g.list.length) {
          const dem = g.list[g.i];
          g.i += 1;
          got[dem.area.id] = (got[dem.area.id] ?? 0) + tryPlace(days, dem, prefs);
        }
      }
    }
  }

  // Nhặt phần còn thiếu do lệch kích thước khối bằng các khoảng trống còn lại (ngày còn nhiều chỗ nhất trước).
  for (const w of weights) {
    for (const a of targets.filter((x) => x.weight === w)) {
      for (let guard = 0; guard < 80; guard++) {
        const short = remaining[a.id] - (got[a.id] ?? 0);
        if (short < 5) break;
        const order = days
          .map((d, idx) => ({ idx, room: d.budget - d.used }))
          .sort((x, y) => y.room - x.room)
          .map((x) => x.idx);
        const len = Math.min(prefs.max_block, Math.max(prefs.min_block, ceilTo(short)));
        const placed = tryPlace(days, { area: a, len, dayIdx: order[0] ?? 0 }, prefs, order);
        if (placed === 0) break;
        got[a.id] = (got[a.id] ?? 0) + placed;
      }
    }
  }

  const blocks = days
    .flatMap((d) => d.placed)
    .sort((a, b) => (a.day === b.day ? a.start_min - b.start_min : a.day < b.day ? -1 : 1));
  const planned: Record<AreaId, number> = {};
  for (const b of blocks) planned[b.area_id] = (planned[b.area_id] ?? 0) + (b.end_min - b.start_min);
  const shortfall: Record<AreaId, number> = {};
  let needMin = 0;
  for (const a of targets) {
    needMin += remaining[a.id];
    shortfall[a.id] = Math.max(0, Math.round((remaining[a.id] - (planned[a.id] ?? 0)) * yieldF));
  }
  const plannedTotal = blocks.reduce((s, b) => s + (b.end_min - b.start_min), 0);
  return {
    blocks,
    planned,
    shortfall,
    needMin,
    capacityMin: total,
    slackMin: Math.max(0, total - plannedTotal),
    days: days.map((d) => ({ day: d.day, slotMin: d.slotMin, budgetMin: d.budget })),
  };
}
