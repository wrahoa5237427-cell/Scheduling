import { useMemo } from 'react';
import { useData } from '../../data/DataProvider';
import { useTimer } from '../focus/TimerProvider';
import { estimateBias } from '../../engine/estimates';
import { assess } from '../../engine/feasibility';
import type { Feasibility } from '../../engine/feasibility';
import { yieldFactor } from '../../engine/insights';
import { isAutoReplaceable, planHorizonEnd, settleCovered } from '../../engine/missed';
import type { PlanArea } from '../../engine/planner';
import { planSchedule } from '../../engine/schedule';
import type { ScheduleResult } from '../../engine/schedule';
import { ceilTo, minutesOfDay } from '../../engine/time';
import { addDays, parseISODate } from '../../lib/dates';
import { useNow } from '../../lib/useNow';
import { effectiveTargets, sumByArea } from '../../lib/stats';
import type { PlanBlock } from '../../types';

export interface PlanPreview {
  result: ScheduleResult;
  feasibility: Feasibility;
  targets: Record<string, number>;
  done: Record<string, number>; // phút đã học trong tuần
  fromDay: string;
  isPast: boolean;
  hasTargets: boolean;
  canPlan: boolean; // có gì để xếp: mục tiêu giờ học hoặc việc
  yieldUsed: number;
}

/**
 * Chạy engine xếp lịch ở phía client để xem trước tuần `ws`: việc có hạn xếp trước, mục tiêu tuần lấp phần còn lại.
 * Truyền `targetOverride` để xem kết quả ngay khi đang sửa mục tiêu (chưa lưu).
 */
export function usePlanPreview(ws: string, targetOverride?: Record<string, number>): PlanPreview {
  const { areas, goals, entries, plan, fixedBlocks, restDays, prefs, today, tasks } = useData();
  const { timer } = useTimer();
  const runningBlockId = timer?.plan_block_id ?? null;
  // Xếp theo giờ hiện tại nên phải tính lại khi thời gian trôi (mỗi phút), nếu không khối mới có thể rơi vào quá khứ.
  const nowTick = Math.floor(useNow(60_000).getTime() / 60_000);
  const timeKey = ws <= today ? nowTick : 0; // tuần sau chưa tới nên không phụ thuộc giờ hiện tại
  return useMemo(() => {
    const we = addDays(ws, 6);
    const fromDay = ws > today ? ws : today;
    // Việc có hạn được nhìn trước 14 ngày, có thể sang tuần sau; replacePlan xóa khối tự xếp tới cùng mốc này.
    const horizonEnd = planHorizonEnd(fromDay, ws);
    const targets = targetOverride ?? effectiveTargets(goals, ws);
    const doneSec = sumByArea(entries, parseISODate(ws), parseISODate(addDays(ws, 7)));
    const done: Record<string, number> = {};
    for (const [id, s] of Object.entries(doneSec)) done[id] = Math.round(s / 60);
    const spent: Record<string, number> = {};
    for (const e of entries) if (e.task_id) spent[e.task_id] = (spent[e.task_id] ?? 0) + e.duration_seconds / 60;
    for (const id of Object.keys(spent)) spent[id] = Math.round(spent[id]);
    // Khối đang có timer chạy không bị xếp lại: nó được giữ nguyên và engine tránh đè lên nó.
    const replaced = (b: PlanBlock) => isAutoReplaceable(b, fromDay, horizonEnd, runningBlockId);
    // Khối đã được học phủ đủ coi như xong: được giữ lại, không bị xếp lại.
    const settled = settleCovered(plan, entries, today).plan;
    const keep = settled.filter((b) => b.day >= ws && b.day <= horizonEnd && !replaced(b));
    const planAreas: PlanArea[] = areas.map((a) => ({
      id: a.id,
      kind: a.kind,
      weight: a.weight,
      preferred_part: a.preferred_part,
    }));
    const now = new Date();
    const y = yieldFactor(entries, now.getTime()) ?? 1;
    const result = planSchedule({
      weekStart: ws,
      fromDay,
      nowMin: fromDay === today ? ceilTo(minutesOfDay(now), 5) : undefined,
      areas: planAreas,
      targets,
      done,
      keep,
      fixed: fixedBlocks,
      restDays,
      prefs,
      yieldFactor: y,
      tasks,
      spent,
      bias: estimateBias(tasks, entries)?.ratio ?? null,
      horizonDays: 14,
      runningBlockId,
    });
    const hasTargets = planAreas.some((a) => a.kind === 'target' && (targets[a.id] ?? 0) > 0);
    return {
      result,
      feasibility: assess(result, hasTargets),
      targets,
      done,
      fromDay,
      isPast: we < today,
      hasTargets,
      canPlan: hasTargets || result.blocks.length > 0 || result.taskRisks.length > 0,
      yieldUsed: y,
    };
  }, [ws, targetOverride, areas, goals, entries, plan, fixedBlocks, restDays, prefs, today, tasks, runningBlockId, timeKey]);
}
