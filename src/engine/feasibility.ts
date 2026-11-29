import type { PlanResult } from './planner.ts';

export type FeasibilityStatus = 'empty' | 'done' | 'ok' | 'tight' | 'over';
export interface Feasibility {
  status: FeasibilityStatus;
  needMin: number;
  capacityMin: number;
  plannedMin: number;
  gapMin: number;
  slackMin: number;
  shortAreas: { area_id: string; shortMin: number }[];
}

/** Trả lời thật thà: tuần này có đủ chỗ cho mục tiêu không. */
export function assess(plan: PlanResult, hasTargets: boolean): Feasibility {
  const plannedMin = Object.values(plan.planned).reduce((s, v) => s + v, 0);
  const gapMin = Object.values(plan.shortfall).reduce((s, v) => s + v, 0);
  const shortAreas = Object.entries(plan.shortfall)
    .filter(([, v]) => v > 0)
    .map(([area_id, shortMin]) => ({ area_id, shortMin }))
    .sort((a, b) => b.shortMin - a.shortMin);
  let status: FeasibilityStatus;
  if (!hasTargets) status = 'empty';
  else if (plan.needMin === 0) status = 'done';
  else if (gapMin > 0) status = 'over';
  else if (plannedMin > plan.capacityMin * 0.9) status = 'tight';
  else status = 'ok';
  return {
    status,
    needMin: plan.needMin,
    capacityMin: plan.capacityMin,
    plannedMin,
    gapMin,
    slackMin: plan.slackMin,
    shortAreas,
  };
}
