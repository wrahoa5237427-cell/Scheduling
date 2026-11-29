export interface ReviewRow {
  area_id: string;
  target: number;
  done: number;
}
export interface Review {
  rows: ReviewRow[];
  targetTotal: number;
  doneTotal: number;
  ratio: number; // 0..1, mỗi lĩnh vực được cắt ở mức mục tiêu để một nơi vượt không che phần thiếu của nơi khác
}
export type ReviewSuggestion = 'keep' | 'lower' | 'raise';

export function reviewWeek(
  targets: Record<string, number>,
  doneMin: Record<string, number>,
  targetAreaIds: string[],
): Review | null {
  const rows: ReviewRow[] = targetAreaIds
    .filter((id) => (targets[id] ?? 0) > 0)
    .map((id) => ({ area_id: id, target: targets[id] ?? 0, done: doneMin[id] ?? 0 }));
  if (rows.length === 0) return null;
  const targetTotal = rows.reduce((s, r) => s + r.target, 0);
  const doneTotal = rows.reduce((s, r) => s + Math.min(r.done, r.target), 0);
  return { rows, targetTotal, doneTotal, ratio: doneTotal / targetTotal };
}

/** Điều chỉnh mục tiêu theo hệ số, làm tròn theo bước 15 phút; mục tiêu 0 giữ nguyên là 0. */
export function adjustTargets(targets: Record<string, number>, factor: number, step = 15): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, m] of Object.entries(targets)) {
    out[id] = m <= 0 ? 0 : Math.max(step, Math.round((m * factor) / step) * step);
  }
  return out;
}

export function reviewCopy(r: Review): { title: string; body: string; suggestion: ReviewSuggestion } {
  const pct = Math.round(r.ratio * 100);
  if (r.ratio >= 1) {
    return {
      title: 'Tuần trước bạn đạt đủ mục tiêu',
      body: 'Bạn có thể giữ nguyên, hoặc tăng nhẹ nếu thấy còn sức. Không bắt buộc phải tăng.',
      suggestion: 'keep',
    };
  }
  if (r.ratio >= 0.7) {
    return {
      title: `Tuần trước bạn đạt ${pct}% mục tiêu`,
      body: 'Gần đạt. Giữ nguyên để tuần này thử lại, hoặc giảm nhẹ nếu thấy hơi căng.',
      suggestion: 'keep',
    };
  }
  return {
    title: `Tuần trước bạn đạt ${pct}% mục tiêu`,
    body: 'Mục tiêu có thể đang cao hơn thời gian thật bạn có. Giảm 10% giúp kế hoạch vừa sức hơn, và bạn luôn có thể tăng lại sau.',
    suggestion: 'lower',
  };
}
