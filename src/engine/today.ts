import type { AreaId, DayState, Energy, FixedBlock, PlanBlock, Prefs, Task, TimeEntry } from '../types.ts';
import { addDays, daysBetween, toISODate } from '../lib/dates.ts';
import { suggestForBlock } from './assign.ts';
import { spreadBacklog } from './backlog.ts';
import { blockStates } from './blocks.ts';
import { scaledEstimate } from './estimates.ts';
import { safePrefs } from './guard.ts';
import { DEFAULT_TASK_MIN, sortByEnergy } from './order.ts';
import { clamp, floorTo, minutesOfDay } from './time.ts';
import { blocksForDate, leadTime } from './windows.ts';

export { DEFAULT_TASK_MIN, sortByEnergy };
export const MAX_MAIN_ITEMS = 3;
export const RETURN_AFTER_DAYS = 3;
export const RETURN_STEP_MIN = 15;

export interface TodayItem {
  key: string;
  kind: 'block' | 'task';
  id: string;
  title: string;
  area_id: AreaId;
  minutes: number | null;
  startMin: number | null;
  endMin: number | null;
  due: string | null;
}
export interface Deadline {
  title: string;
  atMin: number; // giờ bắt đầu chuẩn bị
  startMin: number; // giờ việc cố định bắt đầu
  minutesLeft: number; // tới giờ chuẩn bị (0 = đã đến giờ)
}
export interface ReturnNotice {
  days: number;
  openTasks: number;
  overdueTasks: number;
  stepMin: number;
  spreadDays: number; // việc tồn được trải trong bao nhiêu ngày
  backlogMin: number;
  perDayMin: number;
}
export type PrimaryState = 'now' | 'soon' | 'later' | 'task';
export interface TodayView {
  phase: 'active' | 'rest' | 'closed';
  primary: TodayItem | null;
  primaryState: PrimaryState | null;
  minutesToPrimary: number | null;
  suggestions: Task[]; // việc gợi ý trong khối đang là việc chính
  list: TodayItem[];
  moreCount: number;
  deadline: Deadline | null;
  returnNotice: ReturnNotice | null;
  lastStep: string | null;
  studiedMin: number;
  energy: Energy | null;
}
export interface TodayInput {
  now: Date;
  today: string;
  tasks: Task[];
  plan: PlanBlock[];
  fixed: FixedBlock[];
  dayStates: DayState[];
  entries: TimeEntry[];
  restDays: ReadonlySet<string>;
  prefs: Prefs;
  bias?: number | null; // hệ số ước lượng thực tế so với dự tính
}

/** "Bạn có bao nhiêu phút?": chọn tối đa 3 việc vừa khít, không nhồi quá. */
export function fitToMinutes<T extends { minutes: number | null }>(
  items: T[],
  minutes: number,
  bias: number | null = null,
): { fits: T[]; smallest: T | null } {
  const m = (it: T) => scaledEstimate(it.minutes, bias, DEFAULT_TASK_MIN);
  const fits: T[] = [];
  let used = 0;
  for (const it of items) {
    if (fits.length < MAX_MAIN_ITEMS && used + m(it) <= minutes) {
      fits.push(it);
      used += m(it);
    }
  }
  if (fits.length > 0) return { fits, smallest: null };
  const sorted = [...items].sort((a, b) => m(a) - m(b));
  return { fits: [], smallest: sorted[0] ?? null };
}

/** Số ngày liền trước hôm nay không có phiên học (bỏ qua ngày nghỉ có chủ đích). */
export function gapDays(entries: TimeEntry[], today: string, restDays: ReadonlySet<string>): number {
  if (entries.length === 0) return 0;
  const studied = new Set(entries.map((e) => toISODate(new Date(e.started_at))));
  if (studied.has(today)) return 0;
  let gap = 0;
  for (let i = 1; i <= 60; i++) {
    const d = addDays(today, -i);
    if (studied.has(d)) return gap;
    if (!restDays.has(d)) gap += 1;
  }
  return gap;
}

/** "Bước đầu tiên" đã ghi từ lần học hoặc ngày trước, nếu còn mới (trong 3 ngày). */
export function lastNextStep(entries: TimeEntry[], dayStates: DayState[], today: string): string | null {
  const latest = [...entries].sort((a, b) => (a.ended_at < b.ended_at ? 1 : -1))[0];
  const latestDay = latest ? toISODate(new Date(latest.ended_at)) : '';
  const fromEntry = latest?.next_step?.trim();
  if (fromEntry && daysBetween(latestDay, today) <= 3) return fromEntry;
  const notes = dayStates
    .filter((d) => d.day < today && d.day >= latestDay && daysBetween(d.day, today) <= 3 && d.next_step?.trim())
    .sort((a, b) => (a.day < b.day ? 1 : -1));
  return notes[0]?.next_step?.trim() ?? null;
}

function blockItem(b: PlanBlock): TodayItem {
  return {
    key: `b:${b.id}`,
    kind: 'block',
    id: b.id,
    title: b.title ?? '',
    area_id: b.area_id,
    minutes: b.end_min - b.start_min,
    startMin: b.start_min,
    endMin: b.end_min,
    due: null,
  };
}
function taskItem(t: Task): TodayItem {
  return {
    key: `t:${t.id}`,
    kind: 'task',
    id: t.id,
    title: t.title,
    area_id: t.area_id,
    minutes: t.estimated_minutes,
    startMin: null,
    endMin: null,
    due: t.due_date,
  };
}

export function buildToday(i: TodayInput): TodayView {
  const prefs = safePrefs(i.prefs);
  const nowMin = minutesOfDay(i.now);
  const state = i.dayStates.find((d) => d.day === i.today) ?? null;
  const energy = state?.energy ?? null;
  const phase: TodayView['phase'] = state?.rest ? 'rest' : state?.closed_at ? 'closed' : 'active';
  const bias = i.bias ?? null;

  const todayEntries = i.entries.filter((e) => toISODate(new Date(e.started_at)) === i.today);
  const studiedMin = Math.round(todayEntries.reduce((s, e) => s + e.duration_seconds, 0) / 60);

  const open = i.tasks.filter((t) => t.status === 'TODO');
  const gap = gapDays(i.entries, i.today, i.restDays);
  const returning = phase === 'active' && todayEntries.length === 0 && gap >= RETURN_AFTER_DAYS;

  // Khi quay lại sau thời gian vắng: chỉ hiện phần việc tồn của riêng hôm nay, phần còn lại trải ra các ngày sau.
  const perDayMin = clamp(floorTo(prefs.day_cap_min * 0.2, 5), 30, 90);
  const spread = returning ? spreadBacklog(open, { today: i.today, perDayMin, restDays: i.restDays, bias }) : null;

  let candidates: Task[];
  let dueCount: number;
  if (spread) {
    candidates = spread.days[0]?.tasks ?? [];
    dueCount = open.length;
  } else {
    const due = sortByEnergy(open.filter((t) => t.due_date !== null && t.due_date <= i.today), energy);
    const fillers =
      due.length < MAX_MAIN_ITEMS
        ? sortByEnergy(open.filter((t) => t.due_date === null), energy).slice(0, MAX_MAIN_ITEMS - due.length)
        : [];
    candidates = [...due, ...fillers];
    dueCount = due.length;
  }

  const dayBlocks = i.plan.filter((b) => b.day === i.today);
  const states = blockStates(dayBlocks, i.entries, i.today, nowMin);
  const live = dayBlocks
    .filter((b) => states.get(b.id) === 'now' || states.get(b.id) === 'upcoming')
    .sort((a, b) => a.start_min - b.start_min);
  const current = live.find((b) => states.get(b.id) === 'now');
  const upcoming = live.find((b) => states.get(b.id) === 'upcoming');
  const nextBlock = current ?? upcoming ?? null;

  let primary: TodayItem | null = null;
  let primaryState: PrimaryState | null = null;
  let minutesToPrimary: number | null = null;
  let rest = candidates;
  let suggestions: Task[] = [];
  if (nextBlock) {
    primary = blockItem(nextBlock);
    if (current) primaryState = 'now';
    else {
      minutesToPrimary = nextBlock.start_min - nowMin;
      primaryState = minutesToPrimary <= 30 ? 'soon' : 'later';
    }
    suggestions = suggestForBlock({
      minutes: nextBlock.end_min - nextBlock.start_min,
      areaId: nextBlock.area_id,
      taskId: nextBlock.task_id,
      tasks: i.tasks,
      today: i.today,
      energy,
      bias,
    });
  } else if (candidates.length > 0) {
    primary = taskItem(candidates[0]);
    primaryState = 'task';
    rest = candidates.slice(1);
  }
  const list = rest.slice(0, MAX_MAIN_ITEMS).map(taskItem);
  const shown = (primary?.kind === 'task' ? 1 : 0) + list.length;
  const moreCount = spread ? Math.max(0, open.length - candidates.length) : Math.max(0, dueCount - shown);

  const nextFixed = blocksForDate(i.fixed, i.today)
    .filter((b) => (b.kind === 'school' || b.kind === 'class' || b.kind === 'work') && b.start_min > nowMin)
    .sort((a, b) => a.start_min - b.start_min)[0];
  const deadline: Deadline | null = nextFixed
    ? (() => {
        const atMin = nextFixed.start_min - leadTime(nextFixed.kind, prefs);
        return { title: nextFixed.title, atMin, startMin: nextFixed.start_min, minutesLeft: Math.max(0, atMin - nowMin) };
      })()
    : null;

  const returnNotice: ReturnNotice | null = returning
    ? {
        days: gap,
        openTasks: open.length,
        overdueTasks: open.filter((t) => t.due_date !== null && t.due_date < i.today).length,
        stepMin: RETURN_STEP_MIN,
        spreadDays: spread?.days.length ?? 0,
        backlogMin: spread?.totalMin ?? 0,
        perDayMin,
      }
    : null;

  return {
    phase,
    primary,
    primaryState,
    minutesToPrimary,
    suggestions,
    list,
    moreCount,
    deadline,
    returnNotice,
    lastStep: lastNextStep(i.entries, i.dayStates, i.today),
    studiedMin,
    energy,
  };
}
