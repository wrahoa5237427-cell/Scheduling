import type { Prefs } from '../types.ts';
import { clamp } from './time.ts';

const PARTS = ['any', 'morning', 'afternoon', 'evening'];

/**
 * Ép thiết lập về khoảng hợp lệ trước khi vào engine. Nhờ vậy dù dữ liệu thô sai (NaN, số âm, đảo ngược),
 * các vòng lặp xếp lịch vẫn luôn kết thúc và không tạo khối ngoài giờ.
 */
export function safePrefs(p: Prefs): Prefs {
  const n = (v: unknown, lo: number, hi: number, def: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : def;
  let wake = n(p.wake_min, 0, 1380, 390);
  let sleep = n(p.sleep_min, 60, 1440, 1320);
  if (sleep - wake < 120) {
    wake = 390;
    sleep = 1320;
  }
  const minBlock = n(p.min_block, 5, 120, 20);
  const maxBlock = Math.max(minBlock, n(p.max_block, 5, 240, 50));
  return {
    ...p,
    wake_min: wake,
    sleep_min: sleep,
    min_block: minBlock,
    max_block: maxBlock,
    focus_min: clamp(n(p.focus_min, 5, 240, 40), minBlock, maxBlock),
    buffer_pct: n(p.buffer_pct, 0, 60, 25),
    day_cap_min: n(p.day_cap_min, 30, 1440, 480),
    transition_min: n(p.transition_min, 0, 180, 30),
    study_days_target: n(p.study_days_target, 1, 7, 5),
    best_part: PARTS.includes(p.best_part) ? p.best_part : 'any',
    leisure_cap_min: n(p.leisure_cap_min, 0, 600, 90),
    bed_min: n(p.bed_min, 1080, 1440, 1380),
    wind_down_min: n(p.wind_down_min, 0, 120, 45),
    morning_min: n(p.morning_min, 0, 120, 40),
    after_min: n(p.after_min, 0, 120, 30),
    lunch_start_min: n(p.lunch_start_min, 600, 900, 690),
    lunch_len_min: n(p.lunch_len_min, 0, 120, 60),
    dinner_start_min: n(p.dinner_start_min, 960, 1290, 1080),
    dinner_len_min: n(p.dinner_len_min, 0, 120, 60),
    gate_wait_sec: n(p.gate_wait_sec, 3, 30, 10),
    alternatives: Array.isArray(p.alternatives) ? p.alternatives.filter((x) => typeof x === 'string').slice(0, 5) : [],
    env_done: Array.isArray(p.env_done) ? p.env_done.filter((x) => typeof x === 'string').slice(0, 30) : [],
  };
}
