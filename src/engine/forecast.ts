import { addDays } from '../lib/dates.ts';

export interface ForecastInput {
  remainingMin: number;
  minutesByDay: Record<string, number>; // YYYY-MM-DD -> phút đã học
  today: string;
  windowDays?: number;
  minStudyMin?: number;
}
export type Forecast =
  | { state: 'done' }
  | { state: 'insufficient'; studyDays: number; needed: number }
  | { state: 'ok'; studyDays: number; fastest: string; likely: string; slowest: string; capped: boolean };

export const MIN_STUDY_DAYS = 3;

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Dự báo trung thực: chỉ dựa trên số phút thật của những ngày có học trong cửa sổ gần đây,
 * trả về một khoảng (nhanh nhất / có thể / chậm nhất), không bao giờ là một ngày duy nhất.
 */
export function forecastCompletion(input: ForecastInput): Forecast {
  if (input.remainingMin <= 0) return { state: 'done' };
  const windowDays = input.windowDays ?? 14;
  const minStudy = input.minStudyMin ?? 10;
  const rates: number[] = [];
  for (let i = 0; i < windowDays; i++) {
    const m = input.minutesByDay[addDays(input.today, -i)] ?? 0;
    if (m >= minStudy) rates.push(m);
  }
  if (rates.length < MIN_STUDY_DAYS) {
    return { state: 'insufficient', studyDays: rates.length, needed: MIN_STUDY_DAYS };
  }
  rates.sort((a, b) => a - b);
  const frac = rates.length / windowDays;
  const daysAt = (rate: number) => Math.ceil(input.remainingMin / Math.max(1, rate * frac));
  const fast = daysAt(percentile(rates, 0.9));
  const likely = daysAt(percentile(rates, 0.5));
  const slow = daysAt(percentile(rates, 0.1));
  return {
    state: 'ok',
    studyDays: rates.length,
    fastest: addDays(input.today, Math.min(fast, 730)),
    likely: addDays(input.today, Math.min(likely, 730)),
    slowest: addDays(input.today, Math.min(slow, 730)),
    capped: slow > 365,
  };
}
