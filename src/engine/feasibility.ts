import type { PlanResult } from './planner.ts';
import type { TaskRisk } from './taskplan.ts';

export type FeasibilityStatus = 'empty' | 'done' | 'ok' | 'tight' | 'over';
export interface Feasibility {
  status: FeasibilityStatus;
  hasTargets: boolean; // người dùng có đặt mục tiêu giờ cho lĩnh vực nào không
  needMin: number; // phút khe cần (đã tính yieldFactor)
  goalLeftMin: number; // mục tiêu còn lại chưa học, số thật
  achievableMin: number; // phần của mục tiêu còn lại mà các ngày còn lại xếp được, số thật
  capacityMin: number;
  plannedMin: number;
  gapMin: number; // phần mục tiêu không có chỗ, số thật
  slackMin: number;
  daysLeft: number; // số ngày còn xếp được trong tuần (không tính ngày nghỉ)
  shortAreas: { area_id: string; shortMin: number }[];
  taskRisks: TaskRisk[]; // việc có hạn không đủ chỗ trước hạn
  taskMin: number; // phút đã xếp cho việc có hạn trong tuần
}

/** Trả lời thật thà: tuần này có đủ chỗ cho mục tiêu và các việc có hạn không. */
export function assess(plan: PlanResult & { taskRisks?: TaskRisk[]; taskMin?: number }, hasTargets: boolean): Feasibility {
  const plannedMin = Object.values(plan.planned).reduce((s, v) => s + v, 0);
  const gapMin = Object.values(plan.shortfall).reduce((s, v) => s + v, 0);
  const taskRisks = plan.taskRisks ?? [];
  const taskMin = plan.taskMin ?? 0;
  const shortAreas = Object.entries(plan.shortfall)
    .filter(([, v]) => v > 0)
    .map(([area_id, shortMin]) => ({ area_id, shortMin }))
    .sort((a, b) => b.shortMin - a.shortMin);
  let status: FeasibilityStatus;
  if (!hasTargets && taskMin === 0 && taskRisks.length === 0) status = 'empty';
  else if (gapMin > 0 || taskRisks.length > 0) status = 'over';
  else if (plan.goalLeftMin === 0 && taskMin === 0) status = 'done';
  else if (plannedMin > plan.capacityMin * 0.9) status = 'tight';
  else status = 'ok';
  return {
    status,
    hasTargets,
    needMin: plan.needMin,
    goalLeftMin: plan.goalLeftMin,
    achievableMin: Math.max(0, plan.goalLeftMin - gapMin),
    capacityMin: plan.capacityMin,
    plannedMin,
    gapMin,
    slackMin: plan.slackMin,
    daysLeft: plan.days.length,
    shortAreas,
    taskRisks,
    taskMin,
  };
}
