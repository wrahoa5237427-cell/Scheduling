import type { PlanBlock } from '../types.ts';
import { addDays } from '../lib/dates.ts';

/**
 * Khối "quá giờ mà chưa làm": còn `planned`, nằm trong hôm nay, giờ kết thúc không sau bây giờ.
 * Khối đang có timer chạy không tính (người học vẫn đang làm, dù đã quá giờ dự kiến).
 */
export function isMissed(b: PlanBlock, today: string, nowMin: number, runningId: string | null = null): boolean {
  return b.status === 'planned' && b.day === today && b.end_min <= nowMin && b.id !== runningId;
}

/** Mốc cuối của vùng được xếp lại: việc có hạn được nhìn trước 14 ngày, tối thiểu tới hết tuần đang xem. */
export function planHorizonEnd(fromDay: string, weekStart: string): string {
  const week = addDays(weekStart, 6);
  const ahead = addDays(fromDay, 13);
  return ahead > week ? ahead : week;
}

/**
 * Khối mà engine được phép xóa rồi xếp lại: do engine tự xếp, chưa khóa, còn `planned`, trong vùng [fromDay, horizonEnd].
 * Đây là điều kiện duy nhất cho cả bản xem trước, lúc lưu (replacePlan) và lúc quyết định có cần xếp lại không.
 */
export function isAutoReplaceable(b: PlanBlock, fromDay: string, horizonEnd: string, runningId: string | null = null): boolean {
  return b.id !== runningId && b.source === 'auto' && !b.locked && b.status === 'planned' && b.day >= fromDay && b.day <= horizonEnd;
}

/**
 * Khi xếp lịch, khối đã quá giờ mà chưa làm (do người dùng tự thêm hoặc đã khóa nên được giữ lại) không được tính là
 * "đã phủ" mục tiêu hay việc, và không ăn vào trần giờ học của ngày. Nếu tính, phần chưa làm sẽ không bao giờ được xếp bù.
 * Chỉ đổi bản dùng để tính, không đổi dữ liệu đã lưu.
 */
export function discountMissed(
  keep: readonly PlanBlock[],
  today: string,
  nowMin: number | undefined,
  runningId: string | null = null,
): PlanBlock[] {
  if (nowMin === undefined) return [...keep];
  return keep.map((b) => (isMissed(b, today, nowMin, runningId) ? { ...b, status: 'skipped' as const } : b));
}
