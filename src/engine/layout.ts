import type { Prefs } from '../types.ts';
import { ceilTo, clamp, floorTo } from './time.ts';

export interface Placed<T> {
  item: T;
  col: number; // cột bắt đầu từ 0
  cols: number; // số cột của cụm chồng nhau chứa phần tử này
}

/**
 * Xếp các khoảng thời gian chồng nhau thành các cột song song để không đè chữ lên nhau.
 * Các phần tử không chồng nhau luôn nằm một mình trên cả chiều rộng (cols = 1).
 */
export function layoutColumns<T>(items: T[], range: (t: T) => { start: number; end: number }): Placed<T>[] {
  const sorted = items
    .map((item, idx) => ({ item, idx, ...range(item) }))
    .sort((a, b) => a.start - b.start || b.end - a.end || a.idx - b.idx);
  const out = new Map<number, Placed<T>>();
  let cluster: typeof sorted = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const colEnds: number[] = [];
    const assigned: number[] = [];
    for (const it of cluster) {
      let c = colEnds.findIndex((e) => e <= it.start);
      if (c === -1) {
        c = colEnds.length;
        colEnds.push(it.end);
      } else {
        colEnds[c] = it.end;
      }
      assigned.push(c);
    }
    cluster.forEach((it, i) => out.set(it.idx, { item: it.item, col: assigned[i], cols: colEnds.length }));
    cluster = [];
    clusterEnd = -Infinity;
  };
  for (const it of sorted) {
    if (cluster.length > 0 && it.start >= clusterEnd) flush();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  flush();
  return items.map((_, i) => out.get(i) as Placed<T>);
}

/**
 * Khoảng giờ cần vẽ: mặc định theo giờ thức dậy và giờ học muộn nhất, nhưng mở rộng ra nếu có khối nằm ngoài
 * (ví dụ khối thủ công lúc 05:00 hoặc sau khi người dùng đổi giờ). Nhờ vậy không có khối nào bị ẩn mất.
 */
export function viewRange(
  prefs: Pick<Prefs, 'wake_min' | 'sleep_min'>,
  spans: { start: number; end: number }[],
): { lo: number; hi: number } {
  let lo = prefs.wake_min;
  let hi = prefs.sleep_min;
  for (const s of spans) {
    lo = Math.min(lo, s.start);
    hi = Math.max(hi, s.end);
  }
  lo = floorTo(clamp(lo, 0, 1380), 60);
  hi = ceilTo(clamp(hi, 60, 1440), 60);
  if (hi - lo < 240) hi = Math.min(1440, lo + 240);
  if (hi - lo < 240) lo = Math.max(0, hi - 240);
  return { lo, hi };
}
