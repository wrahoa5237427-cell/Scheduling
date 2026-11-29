import { useMemo } from 'react';
import { useData } from '../../data/DataProvider';
import { useTimer } from '../focus/TimerProvider';
import { assess } from '../../engine/feasibility';
import type { Feasibility } from '../../engine/feasibility';
import { yieldFactor } from '../../engine/insights';
import { planWeek } from '../../engine/planner';
import type { PlanArea, PlanResult } from '../../engine/planner';
import { ceilTo, minutesOfDay } from '../../engine/time';
import { addDays, parseISODate } from '../../lib/dates';
import { effectiveTargets, sumByArea } from '../../lib/stats';
import type { PlanBlock } from '../../types';

export interface PlanPreview {
  result: PlanResult;
  feasibility: Feasibility;
  targets: Record<string, number>;
  done: Record<string, number>; // phút đã học trong tuần
  fromDay: string;
  isPast: boolean;
  hasTargets: boolean;
  yieldUsed: number;
}

/**
 * Chạy engine xếp lịch ở phía client để xem trước tuần `ws`.
 * Truyền `targetOverride` để xem kết quả ngay khi đang sửa mục tiêu (chưa lưu).
 */
export function usePlanPreview(ws: string, targetOverride?: Record<string, number>): PlanPreview {
  const { areas, goals, entries, plan, fixedBlocks, restDays, prefs, today } = useData();
  const { timer } = useTimer();
  const runningBlockId = timer?.plan_block_id ?? null;
  return useMemo(() => {
    const we = addDays(ws, 6);
    const fromDay = ws > today ? ws : today;
    const targets = targetOverride ?? effectiveTargets(goals, ws);
    const doneSec = sumByArea(entries, parseISODate(ws), parseISODate(addDays(ws, 7)));
    const done: Record<string, number> = {};
    for (const [id, s] of Object.entries(doneSec)) done[id] = Math.round(s / 60);
    // Khối đang có timer chạy không bị xếp lại: nó được giữ nguyên và engine tránh đè lên nó.
    const replaced = (b: PlanBlock) =>
      b.id !== runningBlockId && b.source === 'auto' && !b.locked && b.status === 'planned' && b.day >= fromDay;
    const keep = plan.filter((b) => b.day >= ws && b.day <= we && !replaced(b));
    const planAreas: PlanArea[] = areas.map((a) => ({
      id: a.id,
      kind: a.kind,
      weight: a.weight,
      preferred_part: a.preferred_part,
    }));
    const now = new Date();
    const y = yieldFactor(entries, now.getTime()) ?? 1;
    const result = planWeek({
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
      yieldUsed: y,
    };
  }, [ws, targetOverride, areas, goals, entries, plan, fixedBlocks, restDays, prefs, today, runningBlockId]);
}
