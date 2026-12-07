import type { DayPart, Prefs } from '../types.ts';

export const DEFAULT_PREFS: Prefs = {
  wake_min: 390, // 06:30
  sleep_min: 1320, // 22:00
  buffer_pct: 25,
  focus_min: 40,
  min_block: 20,
  max_block: 50,
  day_cap_min: 480,
  study_days_target: 5,
  transition_min: 30,
  best_part: 'any',
  start_cue: '',
  track_tab_leaves: true,
  setup_skipped: false,
  leisure_cap_min: 90,
  bed_min: 1380, // 23:00
  wind_down_min: 45,
  gate_wait_sec: 10,
  urge_plan: '',
  alternatives: [],
  env_done: [],
  streak_on: true,
  streak_since: null,
  streak_best_sec: 0,
  streak_total_sec: 0,
  morning_min: 40,
  after_min: 30,
  lunch_start_min: 690, // 11:30
  lunch_len_min: 60,
  dinner_start_min: 1080, // 18:00
  dinner_len_min: 60,
  auto_plan: true,
};

const PARTS: DayPart[] = ['any', 'morning', 'afternoon', 'evening'];

/** Gộp dữ liệu thô từ DB với giá trị mặc định, ép về khoảng hợp lệ. Không bao giờ ném lỗi. */
export function normalizePrefs(raw: unknown): Prefs {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const num = (key: keyof Prefs, lo: number, hi: number): number => {
    const v = r[key];
    const def = DEFAULT_PREFS[key] as number;
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def;
  };
  const bool = (key: keyof Prefs): boolean =>
    typeof r[key] === 'boolean' ? (r[key] as boolean) : (DEFAULT_PREFS[key] as boolean);

  let wake = num('wake_min', 240, 660);
  let sleep = num('sleep_min', 780, 1440);
  if (sleep - wake < 240) {
    wake = DEFAULT_PREFS.wake_min;
    sleep = DEFAULT_PREFS.sleep_min;
  }
  const minBlock = num('min_block', 10, 60);
  const maxBlock = Math.max(minBlock, num('max_block', 20, 120));
  const focus = Math.min(maxBlock, Math.max(minBlock, num('focus_min', 10, 120)));
  const part = r.best_part;
  const cue = typeof r.start_cue === 'string' ? r.start_cue.slice(0, 160) : '';
  const plan = typeof r.urge_plan === 'string' ? r.urge_plan.slice(0, 160) : '';
  const since = typeof r.streak_since === 'string' && !Number.isNaN(Date.parse(r.streak_since)) ? new Date(Date.parse(r.streak_since)).toISOString() : null;
  const list = (key: string, max: number, len: number): string[] => {
    const v = r[key];
    if (!Array.isArray(v)) return [];
    const out: string[] = [];
    for (const x of v) {
      if (typeof x !== 'string') continue;
      const t = x.trim().slice(0, len);
      if (t !== '' && !out.includes(t)) out.push(t);
      if (out.length >= max) break;
    }
    return out;
  };
  return {
    wake_min: wake,
    sleep_min: sleep,
    buffer_pct: num('buffer_pct', 0, 50),
    focus_min: focus,
    min_block: minBlock,
    max_block: maxBlock,
    day_cap_min: num('day_cap_min', 60, 960),
    study_days_target: num('study_days_target', 1, 7),
    transition_min: num('transition_min', 0, 90),
    best_part: typeof part === 'string' && (PARTS as string[]).includes(part) ? (part as DayPart) : 'any',
    start_cue: cue,
    track_tab_leaves: bool('track_tab_leaves'),
    setup_skipped: bool('setup_skipped'),
    leisure_cap_min: num('leisure_cap_min', 0, 600),
    bed_min: num('bed_min', 1080, 1440),
    wind_down_min: num('wind_down_min', 0, 120),
    gate_wait_sec: num('gate_wait_sec', 3, 30),
    urge_plan: plan,
    alternatives: list('alternatives', 5, 60),
    env_done: list('env_done', 30, 30),
    streak_on: bool('streak_on'),
    streak_since: since,
    streak_best_sec: num('streak_best_sec', 0, 1_000_000_000),
    streak_total_sec: num('streak_total_sec', 0, 1_000_000_000),
    morning_min: num('morning_min', 0, 120),
    after_min: num('after_min', 0, 120),
    lunch_start_min: num('lunch_start_min', 600, 900),
    lunch_len_min: num('lunch_len_min', 0, 120),
    dinner_start_min: num('dinner_start_min', 960, 1290),
    dinner_len_min: num('dinner_len_min', 0, 120),
    auto_plan: bool('auto_plan'),
  };
}
