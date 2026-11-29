// Chuỗi không lướt: đếm thời gian kể từ lần lỡ lướt gần nhất (hoặc từ lúc người dùng bấm bắt đầu).
//
// Đây là ngoại lệ có chủ ý so với nguyên tắc "không dùng chuỗi" ban đầu của web, theo yêu cầu của chủ sản phẩm.
// Vì chuỗi đặt lại về 0 có thể gây "kệ, đằng nào cũng hỏng rồi" (abstinence violation effect), thiết kế đi kèm giảm hại:
//   * Kỷ lục và tổng thời gian không lướt luôn được giữ, đặt lại không xóa chúng.
//   * Giọng điệu sau khi lỡ là trung tính và ngắn, kèm một chạm để bắt đầu lại ngay.
//   * Không thông báo đẩy, không so với người khác, tắt được trong Cài đặt.
// Hàm thuần: nhận thời điểm hiện tại từ ngoài, không đọc đồng hồ hệ thống.
import type { Prefs } from '../types.ts';

export const MAX_STREAK_SEC = 1_000_000_000;
export type StreakState = 'off' | 'idle' | 'running';

type StreakPrefs = Pick<Prefs, 'streak_on' | 'streak_since' | 'streak_best_sec' | 'streak_total_sec'>;
export type StreakPatch = Pick<Prefs, 'streak_since' | 'streak_best_sec' | 'streak_total_sec'>;

export interface StreakView {
  state: StreakState;
  /** Số giây của chuỗi hiện tại. */
  seconds: number;
  /** Kỷ lục, đã tính cả chuỗi đang chạy. */
  best: number;
  /** Tổng thời gian không lướt, đã tính cả chuỗi đang chạy. */
  total: number;
}

const clampSec = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_STREAK_SEC, Math.max(0, Math.round(v))) : 0);
const parseMs = (iso: unknown): number | null => {
  if (typeof iso !== 'string') return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

export function streakView(p: StreakPrefs, nowMs: number): StreakView {
  const best = clampSec(p.streak_best_sec);
  const total = clampSec(p.streak_total_sec);
  if (!p.streak_on) return { state: 'off', seconds: 0, best, total };
  const since = parseMs(p.streak_since);
  if (since === null) return { state: 'idle', seconds: 0, best, total };
  const now = Number.isFinite(nowMs) ? nowMs : since;
  // Đồng hồ máy lệch về tương lai thì coi như vừa bắt đầu, không bao giờ ra số âm.
  const seconds = Math.min(MAX_STREAK_SEC, Math.max(0, Math.floor((now - since) / 1000)));
  return { state: 'running', seconds, best: Math.max(best, seconds), total: Math.min(MAX_STREAK_SEC, total + seconds) };
}

export function startStreak(nowMs: number): Pick<Prefs, 'streak_since'> {
  return { streak_since: new Date(Number.isFinite(nowMs) ? nowMs : 0).toISOString() };
}

/** Thừa nhận một lần lỡ: chuỗi hiện tại về 0 và bắt đầu lại ngay; kỷ lục và tổng thời gian được giữ lại. */
export function resetStreak(p: StreakPrefs, nowMs: number): StreakPatch {
  const v = streakView({ ...p, streak_on: true }, nowMs);
  return { ...startStreak(nowMs), streak_best_sec: v.best, streak_total_sec: v.total };
}

const DAY = 86_400;
/** "3 ngày 4 giờ", "5 giờ 20 phút", "12 phút", "Chưa đầy 1 phút". */
export function formatStreak(seconds: number): string {
  const s = clampSec(seconds);
  if (s < 60) return 'Chưa đầy 1 phút';
  const d = Math.floor(s / DAY);
  const h = Math.floor((s % DAY) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return h > 0 ? `${d} ngày ${h} giờ` : `${d} ngày`;
  if (h > 0) return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
  return `${m} phút`;
}

const MILESTONES = [3600, 6 * 3600, 12 * 3600, DAY, 2 * DAY, 3 * DAY, 5 * DAY, 7 * DAY, 10 * DAY, 14 * DAY, 21 * DAY, 30 * DAY, 45 * DAY, 60 * DAY, 90 * DAY, 120 * DAY, 180 * DAY, 365 * DAY];

/** Mốc kế tiếp để có một đích cụ thể và gần; null khi đã vượt mốc cuối. */
export function nextMilestone(seconds: number): { label: string; remaining: number } | null {
  const s = clampSec(seconds);
  const m = MILESTONES.find((x) => x > s);
  return m === undefined ? null : { label: formatStreak(m), remaining: m - s };
}
