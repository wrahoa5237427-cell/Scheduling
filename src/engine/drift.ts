// Engine "lướt vô thức": hàm thuần, không import React, không đọc đồng hồ hệ thống.
// Ngày hiện tại và phút trong ngày luôn được truyền từ ngoài vào để test được và không lệch múi giờ.
//
// Nguyên tắc (xem ENGINE.md mục 11):
//   * Chỉ tính trên những gì người dùng tự ghi. Web không nhìn thấy ứng dụng khác.
//   * Mọi nhận xét có ngưỡng dữ liệu tối thiểu. Thiếu dữ liệu thì im lặng, không đoán.
//   * Không chấm điểm, không so với người khác, không gán nhãn.
import type {
  DriftDay, DriftLog, DriftSource, DriftTrigger, PhoneState, Prefs, TimeEntry, Urge, UrgeOutcome,
} from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { safePrefs } from './guard.ts';
import { clamp } from './time.ts';

export const SOURCES: readonly DriftSource[] = ['feed', 'video', 'game', 'chat', 'other'];
export const TRIGGERS: readonly DriftTrigger[] = ['bored', 'tired', 'avoid', 'habit', 'notice', 'other'];
export const MAX_DRIFT_MIN = 720;
/** Từ 21:00 trở đi hoặc trước 05:00 tính là "muộn" khi nhìn lại giờ lướt. */
export const LATE_FROM_MIN = 1260;
export const EARLY_BEFORE_MIN = 300;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s: unknown): s is string => typeof s === 'string' && DAY_RE.test(s);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN);

export function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// ---------------------------------------------------------------- Làm sạch dữ liệu thô
/** Bỏ dòng hỏng, ép số phút và giờ về khoảng hợp lệ. Dữ liệu sai không bao giờ làm engine ném lỗi. */
export function cleanLogs(logs: readonly DriftLog[] | null | undefined): DriftLog[] {
  const out: DriftLog[] = [];
  for (const l of logs ?? []) {
    if (!l || !isDay(l.day)) continue;
    const m = num(l.minutes);
    if (!(m >= 1)) continue;
    const at = num(l.at_min);
    out.push({
      ...l,
      minutes: Math.min(MAX_DRIFT_MIN, Math.round(m)),
      at_min: Number.isNaN(at) ? 0 : clamp(Math.round(at), 0, 1439),
      source: SOURCES.includes(l.source) ? l.source : 'other',
    });
  }
  return out;
}

function cleanUrges(urges: readonly Urge[] | null | undefined): Urge[] {
  const out: Urge[] = [];
  for (const u of urges ?? []) {
    if (!u || !isDay(u.day)) continue;
    const at = num(u.at_min);
    out.push({ ...u, at_min: Number.isNaN(at) ? 0 : clamp(Math.round(at), 0, 1439) });
  }
  return out;
}

// ---------------------------------------------------------------- Tổng hợp theo ngày và khoảng ngày
export interface DriftDaySum {
  day: string;
  total: number;
  planned: number;
  unplanned: number;
  count: number;
}

/** Tổng hợp một ngày từ các lần tự ghi. `unplanned` là phần không hẹn trước. */
export function dayDrift(day: string, logs: readonly DriftLog[]): DriftDaySum {
  let total = 0;
  let planned = 0;
  let count = 0;
  for (const l of cleanLogs(logs)) {
    if (l.day !== day) continue;
    total += l.minutes;
    if (l.planned) planned += l.minutes;
    count += 1;
  }
  return { day, total, planned, unplanned: total - planned, count };
}

export interface DriftRange {
  days: DriftDaySum[];
  total: number;
  planned: number;
  unplanned: number;
  count: number;
  bySource: Record<DriftSource, number>;
  byTrigger: Record<DriftTrigger | 'none', number>;
  rated: { minutes: number; worth: number; neutral: number; notWorth: number };
  lateMinutes: number;
}

/** Tổng hợp `days` ngày liên tiếp bắt đầu từ `fromDay` (tối đa 366 ngày). */
export function rangeDrift(fromDay: string, days: number, logs: readonly DriftLog[]): DriftRange {
  const n = clamp(Math.round(Number.isFinite(days) ? days : 1), 1, 366);
  const list = cleanLogs(logs);
  const byDay = new Map<string, DriftLog[]>();
  for (const l of list) {
    const arr = byDay.get(l.day);
    if (arr) arr.push(l);
    else byDay.set(l.day, [l]);
  }
  const range: DriftRange = {
    days: [],
    total: 0,
    planned: 0,
    unplanned: 0,
    count: 0,
    bySource: { feed: 0, video: 0, game: 0, chat: 0, other: 0 },
    byTrigger: { bored: 0, tired: 0, avoid: 0, habit: 0, notice: 0, other: 0, none: 0 },
    rated: { minutes: 0, worth: 0, neutral: 0, notWorth: 0 },
    lateMinutes: 0,
  };
  for (let i = 0; i < n; i++) {
    const day = addDays(fromDay, i);
    const d: DriftDaySum = { day, total: 0, planned: 0, unplanned: 0, count: 0 };
    for (const l of byDay.get(day) ?? []) {
      d.total += l.minutes;
      d.count += 1;
      if (l.planned) d.planned += l.minutes;
      range.bySource[l.source] += l.minutes;
      range.byTrigger[l.trigger ?? 'none'] += l.minutes;
      if (l.worth) {
        range.rated.minutes += l.minutes;
        if (l.worth === 'worth') range.rated.worth += l.minutes;
        else if (l.worth === 'neutral') range.rated.neutral += l.minutes;
        else range.rated.notWorth += l.minutes;
      }
      if (l.at_min >= LATE_FROM_MIN || l.at_min < EARLY_BEFORE_MIN) range.lateMinutes += l.minutes;
    }
    d.unplanned = d.total - d.planned;
    range.days.push(d);
    range.total += d.total;
    range.planned += d.planned;
    range.unplanned += d.unplanned;
    range.count += d.count;
  }
  return range;
}

/** Số liệu cả ngày lấy từ điện thoại (nhập tay); null nếu hôm đó chưa nhập. */
export function deviceMinutes(day: string, days: readonly DriftDay[]): number | null {
  for (const d of days ?? []) {
    if (d && d.day === day) {
      const m = num(d.minutes);
      return Number.isNaN(m) ? null : clamp(Math.round(m), 0, 1440);
    }
  }
  return null;
}

// ---------------------------------------------------------------- Quỹ lướt trong ngày
export interface LeisureBudget {
  state: 'off' | 'ok' | 'near' | 'over';
  cap: number;
  used: number;
  remaining: number;
}

/** Quỹ lướt: tổng thời gian lướt (có hẹn hay không) so với mức người dùng tự đặt. Chỉ nhắc, không khóa gì. */
export function leisureBudget(cap: number, day: string, logs: readonly DriftLog[]): LeisureBudget {
  const used = dayDrift(day, logs).total;
  const c = Number.isFinite(cap) ? Math.max(0, Math.round(cap)) : 0;
  if (c === 0) return { state: 'off', cap: 0, used, remaining: 0 };
  const state = used >= c ? 'over' : used >= c * 0.8 ? 'near' : 'ok';
  return { state, cap: c, used, remaining: Math.max(0, c - used) };
}

// ---------------------------------------------------------------- Khung giờ dễ lướt vô thức
export const RISK_LOOKBACK_DAYS = 28;
export const RISK_MIN_EVENTS = 8;
export const RISK_MIN_DAYS = 5;
export const RISK_MIN_SHARE = 0.35;
export const RISK_LEN_MIN = 120;

export interface RiskWindow {
  startMin: number;
  lenMin: number;
  share: number; // phần trăm số lần (0..1) rơi vào khung này
  events: number; // tổng số lần xét
}

/**
 * Tìm khung 2 giờ có nhiều lần lướt không hẹn trước và lần bấm Khoan đã nhất trong 28 ngày gần đây.
 * Cần ít nhất 8 lần trong 5 ngày khác nhau và khung phải chứa từ 35% số lần, nếu không trả null.
 * Khung được phép vắt qua nửa đêm (23:00 đến 01:00).
 */
export function riskWindow(logs: readonly DriftLog[], urges: readonly Urge[], today: string): RiskWindow | null {
  const from = addDays(today, -(RISK_LOOKBACK_DAYS - 1));
  const hours = new Array<number>(24).fill(0);
  const days = new Set<string>();
  let events = 0;
  const add = (day: string, atMin: number) => {
    if (day < from || day > today) return;
    hours[Math.floor(atMin / 60)] += 1;
    days.add(day);
    events += 1;
  };
  for (const l of cleanLogs(logs)) if (!l.planned) add(l.day, l.at_min);
  for (const u of cleanUrges(urges)) if (u.outcome !== 'needed') add(u.day, u.at_min);
  if (events < RISK_MIN_EVENTS || days.size < RISK_MIN_DAYS) return null;
  let best = -1;
  let bestCount = -1;
  for (let h = 0; h < 24; h++) {
    const c = hours[h] + hours[(h + 1) % 24];
    if (c > bestCount) {
      best = h;
      bestCount = c;
    }
  }
  const share = bestCount / events;
  if (share < RISK_MIN_SHARE) return null;
  return { startMin: best * 60, lenMin: RISK_LEN_MIN, share, events };
}

export function inRiskWindow(nowMin: number, w: RiskWindow | null): boolean {
  if (!w || !Number.isFinite(nowMin)) return false;
  return (((Math.round(nowMin) - w.startMin) % 1440) + 1440) % 1440 < w.lenMin;
}

// ---------------------------------------------------------------- Hạ nhịp trước giờ ngủ
export type WindDownState = 'off' | 'day' | 'active' | 'night';
export interface WindDown {
  state: WindDownState;
  startMin: number;
  bedMin: number;
  minutesToBed: number;
}

/**
 * off: người dùng tắt hạ nhịp. day: ban ngày. active: trong khoảng hạ nhịp.
 * night: đã quá giờ ngủ (hoặc chưa tới giờ thức dậy).
 */
export function windDown(prefs: Prefs, nowMin: number): WindDown {
  const p = safePrefs(prefs);
  const bed = clamp(p.bed_min, 1080, 1440);
  const wd = clamp(p.wind_down_min, 0, 120);
  const start = bed - wd;
  const now = Number.isFinite(nowMin) ? clamp(Math.round(nowMin), 0, 1439) : 0;
  const base = { startMin: start, bedMin: bed, minutesToBed: Math.max(0, bed - now) };
  if (wd === 0) return { ...base, state: 'off' };
  if (now < p.wake_min || now >= bed) return { ...base, state: 'night', minutesToBed: 0 };
  if (now >= start) return { ...base, state: 'active' };
  return { ...base, state: 'day' };
}

// ---------------------------------------------------------------- Việc thay thế và câu hỏi ở Khoan đã
export interface Alternative {
  id: string;
  text: string;
  when: 'any' | 'day' | 'night';
}

export const DEFAULT_ALTERNATIVES: readonly Alternative[] = [
  { id: 'water', text: 'Uống một cốc nước, đứng dậy đi quanh phòng 2 phút.', when: 'any' },
  { id: 'recall', text: 'Che bài vừa học, thử nhớ lại 3 ý chính rồi mở ra kiểm tra.', when: 'day' },
  { id: 'thought', text: 'Viết điều đang nghĩ vào thùng ý nghĩ, xử lý sau.', when: 'any' },
  { id: 'breath', text: 'Thở chậm 6 nhịp, thở ra dài hơn hít vào.', when: 'any' },
  { id: 'stretch', text: 'Giãn cổ và vai 2 phút, nhìn ra xa khỏi màn hình.', when: 'any' },
  { id: 'five', text: 'Làm việc đang né chỉ 5 phút. Hết 5 phút muốn dừng cũng được.', when: 'day' },
  { id: 'tomorrow', text: 'Viết 3 việc cho ngày mai, rồi để điện thoại ở xa giường.', when: 'night' },
  { id: 'paper', text: 'Đọc vài trang sách giấy hoặc vở ghi.', when: 'night' },
  { id: 'charge', text: 'Cắm sạc điện thoại ở chỗ không với tới được từ giường.', when: 'night' },
];

function pick<T>(arr: readonly T[], start: number, k: number): T[] {
  if (arr.length === 0 || k <= 0) return [];
  const n = Math.min(k, arr.length);
  const s = ((Math.round(start) % arr.length) + arr.length) % arr.length;
  return Array.from({ length: n }, (_, i) => arr[(s + i) % arr.length]);
}

/**
 * Gợi ý việc thay thế. Việc người dùng tự viết được ưu tiên (tối đa 2), phần còn lại lấy từ danh sách
 * mặc định theo ban ngày hay ban đêm. `seed` (ví dụ số lần bấm hôm nay) xoay vòng để không lặp mãi một câu.
 */
export function alternativesFor(prefs: Prefs, nowMin: number, seed: number, limit = 3): string[] {
  const p = safePrefs(prefs);
  const w = windDown(p, nowMin);
  const night = w.state === 'active' || w.state === 'night';
  const custom = p.alternatives.map((x) => x.trim()).filter((x) => x !== '');
  const defaults = DEFAULT_ALTERNATIVES.filter((a) => a.when === 'any' || a.when === (night ? 'night' : 'day')).map((a) => a.text);
  const mine = pick(custom, seed, Math.min(2, limit));
  const rest = pick(defaults, seed, limit - mine.length);
  return [...mine, ...rest].slice(0, limit);
}

export const PAUSE_PROMPTS: readonly string[] = [
  'Bạn đang định làm gì?',
  'Điều gì đang kéo bạn tới đây lúc này?',
  'Mười phút nữa nhìn lại, bạn muốn mình đang ở đâu?',
  'Bạn mở vì cần, hay vì tay đã quen?',
  'Một hơi thở chậm trước đã. Rồi chọn.',
];

/** Câu hỏi xoay vòng để người dùng không quen mắt rồi bỏ qua. */
export function pausePrompt(n: number): string {
  return PAUSE_PROMPTS[((Math.round(Number.isFinite(n) ? n : 0) % PAUSE_PROMPTS.length) + PAUSE_PROMPTS.length) % PAUSE_PROMPTS.length];
}

/** Đoán loại từ tên ứng dụng gõ tự do hoặc từ đường dẫn Shortcuts. Không đoán được thì là "Khác". */
export function guessSource(app: string | null | undefined): DriftSource {
  const a = (app ?? '').toLowerCase();
  if (/(tiktok|reels|shorts|douyin|youtube|netflix|twitch)/.test(a)) return 'video';
  if (/(facebook|instagram|twitter|threads|reddit|snapchat|weibo|\bx\b)/.test(a)) return 'feed';
  if (/(zalo|messenger|telegram|whatsapp|discord|line|viber)/.test(a)) return 'chat';
  if (/(game|liên quân|lien quan|pubg|roblox|minecraft|genshin|free ?fire|lol)/.test(a)) return 'game';
  return 'other';
}

// ---------------------------------------------------------------- Thống kê Khoan đã
export interface UrgeStats {
  total: number;
  byOutcome: Record<UrgeOutcome, number>;
  /** Số lần dừng lại hoặc đổi việc: stopped + alt. */
  resisted: number;
  /** Số lần đáng xét: loại các lần "cần dùng thật". */
  considered: number;
}

export function urgeStats(urges: readonly Urge[], fromDay: string, days: number): UrgeStats {
  const to = addDays(fromDay, clamp(Math.round(Number.isFinite(days) ? days : 1), 1, 366) - 1);
  const byOutcome: Record<UrgeOutcome, number> = { stopped: 0, alt: 0, timed: 0, needed: 0, opened: 0 };
  let total = 0;
  for (const u of cleanUrges(urges)) {
    if (u.day < fromDay || u.day > to || !(u.outcome in byOutcome)) continue;
    byOutcome[u.outcome] += 1;
    total += 1;
  }
  return { total, byOutcome, resisted: byOutcome.stopped + byOutcome.alt, considered: total - byOutcome.needed };
}

// ---------------------------------------------------------------- Nhận xét (ngưỡng dữ liệu chặt)
export type DriftInsight =
  | { kind: 'week_change'; thisWeek: number; lastWeek: number }
  | { kind: 'trigger'; trigger: DriftTrigger; pct: number }
  | { kind: 'late'; pct: number }
  | { kind: 'not_worth'; pct: number }
  | { kind: 'gate'; resisted: number; considered: number };

const distinctDays = (r: DriftRange) => r.days.filter((d) => d.count > 0).length;

/**
 * Tối đa 3 nhận xét, theo thứ tự hữu ích. Mỗi nhận xét có ngưỡng riêng; chưa đủ dữ liệu thì không nói gì.
 * Tuần = 7 ngày liên tiếp kết thúc vào `today`.
 */
export function driftInsights(logs: readonly DriftLog[], urges: readonly Urge[], today: string): DriftInsight[] {
  const out: DriftInsight[] = [];
  const thisWeek = rangeDrift(addDays(today, -6), 7, logs);
  const lastWeek = rangeDrift(addDays(today, -13), 7, logs);
  if (distinctDays(thisWeek) >= 3 && distinctDays(lastWeek) >= 3) {
    const diff = thisWeek.unplanned - lastWeek.unplanned;
    if (Math.abs(diff) >= 15 && Math.abs(diff) / Math.max(1, lastWeek.unplanned) >= 0.15) {
      out.push({ kind: 'week_change', thisWeek: thisWeek.unplanned, lastWeek: lastWeek.unplanned });
    }
  }
  const month = rangeDrift(addDays(today, -27), 28, logs);
  const withTrigger = cleanLogs(logs).filter((l) => l.trigger !== null && l.day >= addDays(today, -27) && l.day <= today);
  if (withTrigger.length >= 8) {
    const known = (Object.entries(month.byTrigger) as [DriftTrigger | 'none', number][]).filter(([k]) => k !== 'none' && k !== 'other');
    known.sort((a, b) => b[1] - a[1]);
    const totalTrig = month.total - month.byTrigger.none;
    if (known.length > 0 && totalTrig > 0 && known[0][1] / totalTrig >= 0.4) {
      out.push({ kind: 'trigger', trigger: known[0][0] as DriftTrigger, pct: Math.round((known[0][1] / totalTrig) * 100) });
    }
  }
  const fortnight = rangeDrift(addDays(today, -13), 14, logs);
  if (fortnight.total >= 60 && fortnight.lateMinutes / fortnight.total >= 0.5) {
    out.push({ kind: 'late', pct: Math.round((fortnight.lateMinutes / fortnight.total) * 100) });
  }
  if (fortnight.rated.minutes >= 60 && fortnight.rated.notWorth / fortnight.rated.minutes >= 0.4) {
    out.push({ kind: 'not_worth', pct: Math.round((fortnight.rated.notWorth / fortnight.rated.minutes) * 100) });
  }
  const gate = urgeStats(urges, addDays(today, -13), 14);
  if (gate.considered >= 6) out.push({ kind: 'gate', resisted: gate.resisted, considered: gate.considered });
  return out.slice(0, 3);
}

// ---------------------------------------------------------------- So sánh các phiên học
export const MIN_SESSION_SEC = 600;
export const MIN_GROUP_SESSIONS = 8;

export interface SessionGroup<K extends string> {
  key: K;
  sessions: number;
  hours: number;
  /** Số lần bấm "Mình vừa lạc" trên mỗi giờ học. */
  wanderPerHour: number;
  /** Tỷ lệ phiên tự đánh giá là Xong, trên các phiên có đánh giá; null nếu dưới 3 phiên có đánh giá. */
  doneRate: number | null;
  rated: number;
  /** Phần thời gian rời tab so với thời gian học. */
  awayShare: number;
}

/** Gom các phiên đủ dài theo một khóa. Phiên không có khóa (null) bị bỏ qua. */
export function groupSessions<K extends string>(entries: readonly TimeEntry[], keyOf: (e: TimeEntry) => K | null): SessionGroup<K>[] {
  const acc = new Map<K, { n: number; sec: number; wander: number; done: number; rated: number; away: number }>();
  for (const e of entries ?? []) {
    if (!e || !(num(e.duration_seconds) >= MIN_SESSION_SEC)) continue;
    const key = keyOf(e);
    if (key === null) continue;
    const g = acc.get(key) ?? { n: 0, sec: 0, wander: 0, done: 0, rated: 0, away: 0 };
    g.n += 1;
    g.sec += e.duration_seconds;
    g.wander += Math.max(0, num(e.distractions) || 0);
    g.away += Math.max(0, num(e.away_seconds) || 0);
    if (e.outcome) {
      g.rated += 1;
      if (e.outcome === 'done') g.done += 1;
    }
    acc.set(key, g);
  }
  return [...acc.entries()]
    .map(([key, g]) => ({
      key,
      sessions: g.n,
      hours: g.sec / 3600,
      wanderPerHour: g.wander / (g.sec / 3600),
      doneRate: g.rated >= 3 ? g.done / g.rated : null,
      rated: g.rated,
      awayShare: Math.min(1, g.away / g.sec),
    }))
    .sort((a, b) => b.sessions - a.sessions);
}

export interface GroupVerdict {
  reliable: boolean;
  /** Số phiên còn thiếu để có hai nhóm cùng đủ MIN_GROUP_SESSIONS phiên. */
  missing: number;
}

export function compareGroups<K extends string>(groups: readonly SessionGroup<K>[]): GroupVerdict {
  const sorted = [...groups].map((g) => g.sessions).sort((a, b) => b - a);
  const a = sorted[0] ?? 0;
  const b = sorted[1] ?? 0;
  const reliable = a >= MIN_GROUP_SESSIONS && b >= MIN_GROUP_SESSIONS;
  return { reliable, missing: reliable ? 0 : Math.max(0, MIN_GROUP_SESSIONS - a) + Math.max(0, MIN_GROUP_SESSIONS - b) };
}

export function phoneGroups(entries: readonly TimeEntry[]): SessionGroup<PhoneState>[] {
  return groupSessions(entries, (e) => e.phone_state ?? null);
}

/** Chỉ xét các phiên đã khai vị trí điện thoại, để không trộn với dữ liệu trước khi có tính năng. */
export function dndGroups(entries: readonly TimeEntry[]): SessionGroup<'dnd' | 'no_dnd'>[] {
  return groupSessions(entries, (e) => (e.phone_state ? (e.phone_dnd ? 'dnd' : 'no_dnd') : null));
}

