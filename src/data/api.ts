// Toàn bộ truy cập database nằm ở đây. RLS ở Postgres đảm bảo chỉ thấy dữ liệu của chính mình,
// nên không cần filter user_id ở client (user_id có default auth.uid() ở phía DB).
import { supabase } from '../lib/supabase';
import type {
  Area, AreaInput, DayState, DetoxDay, DetoxProgram, DriftDay, DriftLog, DriftLogInput, Experiment, ExperimentInput, ExperimentStatus,
  FixedBlock, FixedBlockInput, PlanBlock, PlanBlockInput, Prefs, Project, ProjectInput, ProjectStatus, Task,
  Countdown, CountdownInput, TaskInput, TaskStatus, Thought, TimeEntry, TimeEntryInput, Urge, UrgeInput, WeeklyGoal,
} from '../types';

function check(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

const ENTRY_COLS =
  'id, area_id, project_id, task_id, started_at, ended_at, duration_seconds, outcome, next_step, planned_seconds, distractions, tab_leaves, plan_block_id, away_seconds, phone_state, phone_dnd';
const DRIFT_COLS = 'id, day, at_min, minutes, source, trigger, worth, planned, via';
const URGE_COLS = 'id, day, at_min, src, outcome, wait_sec';
const EXP_COLS = 'id, kind, metric, start_day, days, baseline_days, status, note, created_at';
const PLAN_COLS = 'id, day, start_min, end_min, area_id, task_id, title, status, source, locked';
const FIXED_COLS = 'id, title, kind, weekday, on_date, start_min, end_min';
const DAY_COLS = 'day, energy, rest, closed_at, next_step';

// ---- areas
export async function fetchAreas(): Promise<Area[]> {
  const { data, error } = await supabase
    .from('areas')
    .select('id, name, color, kind, weight, preferred_part, sort_order, archived')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  check(error);
  return (data ?? []) as Area[];
}
export async function insertAreas(rows: (AreaInput & { sort_order: number })[]): Promise<Area[]> {
  const { data, error } = await supabase
    .from('areas')
    .insert(rows)
    .select('id, name, color, kind, weight, preferred_part, sort_order, archived');
  check(error);
  return (data ?? []) as Area[];
}
export async function updateArea(id: string, patch: Partial<AreaInput> & { archived?: boolean }): Promise<Area> {
  const { data, error } = await supabase
    .from('areas')
    .update(patch)
    .eq('id', id)
    .select('id, name, color, kind, weight, preferred_part, sort_order, archived')
    .single();
  check(error);
  return data as Area;
}

// ---- tasks
export async function fetchTasks(): Promise<Task[]> {
  const { data, error } = await supabase.from('tasks').select('*').order('created_at', { ascending: false }).limit(5000);
  check(error);
  return (data ?? []) as Task[];
}
export async function insertTask(input: TaskInput, id?: string): Promise<Task> {
  const row: TaskInput & { id?: string } = id ? { ...input, id } : input;
  const { data, error } = await supabase.from('tasks').insert(row).select().single();
  check(error);
  return data as Task;
}
export async function updateTask(id: string, patch: Partial<TaskInput> & { status?: TaskStatus }): Promise<Task> {
  const { data, error } = await supabase.from('tasks').update(patch).eq('id', id).select().single();
  check(error);
  return data as Task;
}
export async function deleteTask(id: string): Promise<void> {
  const { error } = await supabase.from('tasks').delete().eq('id', id);
  check(error);
}

// ---- projects
export async function fetchProjects(): Promise<Project[]> {
  const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
  check(error);
  return (data ?? []) as Project[];
}
export async function insertProject(input: ProjectInput): Promise<Project> {
  const { data, error } = await supabase.from('projects').insert(input).select().single();
  check(error);
  return data as Project;
}
export async function updateProject(
  id: string,
  patch: Partial<Pick<Project, 'name' | 'description'>> & { status?: ProjectStatus },
): Promise<Project> {
  const { data, error } = await supabase.from('projects').update(patch).eq('id', id).select().single();
  check(error);
  return data as Project;
}
export async function deleteProject(id: string): Promise<void> {
  const { error } = await supabase.from('projects').delete().eq('id', id);
  check(error);
}

// ---- time entries
export async function fetchTimeEntries(sinceISO: string): Promise<TimeEntry[]> {
  const { data, error } = await supabase
    .from('time_entries')
    .select(ENTRY_COLS)
    .gte('started_at', sinceISO)
    .order('started_at', { ascending: false })
    .limit(5000);
  check(error);
  return (data ?? []) as TimeEntry[];
}
export async function insertTimeEntry(input: TimeEntryInput): Promise<TimeEntry> {
  const { data, error } = await supabase
    .from('time_entries')
    .insert({ away_seconds: 0, phone_state: null, phone_dnd: false, ...input })
    .select(ENTRY_COLS)
    .single();
  check(error);
  return data as TimeEntry;
}
export async function deleteTimeEntry(id: string): Promise<void> {
  const { error } = await supabase.from('time_entries').delete().eq('id', id);
  check(error);
}

// ---- weekly goals
export async function fetchGoals(): Promise<WeeklyGoal[]> {
  const { data, error } = await supabase
    .from('weekly_goals')
    .select('id, area_id, target_minutes, week_start')
    .order('week_start', { ascending: false })
    .limit(2000);
  check(error);
  return (data ?? []) as WeeklyGoal[];
}
export async function upsertGoals(
  userId: string,
  rows: { area_id: string; target_minutes: number; week_start: string }[],
): Promise<WeeklyGoal[]> {
  const { data, error } = await supabase
    .from('weekly_goals')
    .upsert(
      rows.map((r) => ({ ...r, user_id: userId })),
      { onConflict: 'user_id,area_id,week_start' },
    )
    .select('id, area_id, target_minutes, week_start');
  check(error);
  return (data ?? []) as WeeklyGoal[];
}

// ---- fixed blocks (lịch cố định)
export async function fetchFixedBlocks(): Promise<FixedBlock[]> {
  const { data, error } = await supabase.from('fixed_blocks').select(FIXED_COLS).order('start_min', { ascending: true });
  check(error);
  return (data ?? []) as FixedBlock[];
}
export async function insertFixedBlocks(rows: FixedBlockInput[]): Promise<FixedBlock[]> {
  const { data, error } = await supabase.from('fixed_blocks').insert(rows).select(FIXED_COLS);
  check(error);
  return (data ?? []) as FixedBlock[];
}
export async function deleteFixedBlock(id: string): Promise<void> {
  const { error } = await supabase.from('fixed_blocks').delete().eq('id', id);
  check(error);
}

// ---- plan blocks (kế hoạch tuần)
export async function fetchPlanBlocks(fromISO: string, toISO: string): Promise<PlanBlock[]> {
  const { data, error } = await supabase
    .from('plan_blocks')
    .select(PLAN_COLS)
    .gte('day', fromISO)
    .lte('day', toISO)
    .order('day', { ascending: true })
    .order('start_min', { ascending: true });
  check(error);
  return (data ?? []) as PlanBlock[];
}
export async function insertPlanBlocks(rows: (PlanBlockInput & { id?: string })[]): Promise<PlanBlock[]> {
  const { data, error } = await supabase.from('plan_blocks').insert(rows).select(PLAN_COLS);
  check(error);
  return (data ?? []) as PlanBlock[];
}
export async function updatePlanBlock(
  id: string,
  patch: Partial<Pick<PlanBlock, 'start_min' | 'end_min' | 'area_id' | 'title' | 'status' | 'locked' | 'day'>>,
): Promise<PlanBlock> {
  const { data, error } = await supabase.from('plan_blocks').update(patch).eq('id', id).select(PLAN_COLS).single();
  check(error);
  return data as PlanBlock;
}
export async function deletePlanBlock(id: string): Promise<void> {
  const { error } = await supabase.from('plan_blocks').delete().eq('id', id);
  check(error);
}
/** Xóa các khối do web tự xếp, chưa khóa, chưa làm, trong khoảng ngày. `keepId`: khối đang có timer chạy, không được xóa. */
export async function deleteAutoPlanBlocks(fromISO: string, toISO: string, keepId: string | null = null): Promise<void> {
  let q = supabase
    .from('plan_blocks')
    .delete()
    .eq('source', 'auto')
    .eq('locked', false)
    .eq('status', 'planned')
    .gte('day', fromISO)
    .lte('day', toISO);
  if (keepId) q = q.neq('id', keepId);
  const { error } = await q;
  check(error);
}

// ---- day states
export async function fetchDayStates(sinceISO: string): Promise<DayState[]> {
  const { data, error } = await supabase.from('day_states').select(DAY_COLS).gte('day', sinceISO);
  check(error);
  return (data ?? []) as DayState[];
}
export async function upsertDayState(userId: string, row: DayState): Promise<DayState> {
  const { data, error } = await supabase
    .from('day_states')
    .upsert({ ...row, user_id: userId }, { onConflict: 'user_id,day' })
    .select(DAY_COLS)
    .single();
  check(error);
  return data as DayState;
}

// ---- thoughts (thùng ý nghĩ)
export async function fetchThoughts(): Promise<Thought[]> {
  const { data, error } = await supabase
    .from('thoughts')
    .select('id, body, resolved, created_at')
    .eq('resolved', false)
    .order('created_at', { ascending: false })
    .limit(200);
  check(error);
  return (data ?? []) as Thought[];
}
export async function insertThought(body: string, id?: string): Promise<Thought> {
  const { data, error } = await supabase.from('thoughts').insert(id ? { body, id } : { body }).select('id, body, resolved, created_at').single();
  check(error);
  return data as Thought;
}
export async function resolveThought(id: string): Promise<void> {
  const { error } = await supabase.from('thoughts').update({ resolved: true }).eq('id', id);
  check(error);
}

// ---- countdowns (đếm ngược tới mốc lớn)
const CD_COLS = 'id, title, due_at, area_id, note, done, created_at';
export async function fetchCountdowns(): Promise<Countdown[]> {
  const { data, error } = await supabase.from('countdowns').select(CD_COLS).order('due_at', { ascending: true }).limit(300);
  check(error);
  return (data ?? []) as Countdown[];
}
export async function insertCountdown(input: CountdownInput, id?: string): Promise<Countdown> {
  const row: CountdownInput & { id?: string } = id ? { ...input, id } : input;
  const { data, error } = await supabase.from('countdowns').insert(row).select(CD_COLS).single();
  check(error);
  return data as Countdown;
}
export async function updateCountdown(id: string, patch: Partial<CountdownInput> & { done?: boolean }): Promise<Countdown> {
  const { data, error } = await supabase.from('countdowns').update(patch).eq('id', id).select(CD_COLS).single();
  check(error);
  return data as Countdown;
}
export async function deleteCountdown(id: string): Promise<void> {
  const { error } = await supabase.from('countdowns').delete().eq('id', id);
  check(error);
}

// ---- lướt vô thức
export async function fetchDriftLogs(sinceDay: string): Promise<DriftLog[]> {
  const { data, error } = await supabase.from('drift_logs').select(DRIFT_COLS).gte('day', sinceDay).order('day', { ascending: false }).limit(5000);
  check(error);
  return (data ?? []) as DriftLog[];
}
export async function insertDriftLog(input: DriftLogInput, id?: string): Promise<DriftLog> {
  const row: DriftLogInput & { id?: string } = id ? { ...input, id } : input;
  const { data, error } = await supabase.from('drift_logs').insert(row).select(DRIFT_COLS).single();
  check(error);
  return data as DriftLog;
}
export async function deleteDriftLog(id: string): Promise<void> {
  const { error } = await supabase.from('drift_logs').delete().eq('id', id);
  check(error);
}
export async function fetchDriftDays(sinceDay: string): Promise<DriftDay[]> {
  const { data, error } = await supabase.from('drift_days').select('day, minutes, pickups').gte('day', sinceDay);
  check(error);
  return (data ?? []) as DriftDay[];
}
export async function upsertDriftDay(userId: string, row: DriftDay): Promise<DriftDay> {
  const { data, error } = await supabase
    .from('drift_days')
    .upsert({ ...row, user_id: userId }, { onConflict: 'user_id,day' })
    .select('day, minutes, pickups')
    .single();
  check(error);
  return data as DriftDay;
}
export async function fetchUrges(sinceDay: string): Promise<Urge[]> {
  const { data, error } = await supabase.from('urges').select(URGE_COLS).gte('day', sinceDay).order('day', { ascending: false }).limit(5000);
  check(error);
  return (data ?? []) as Urge[];
}
export async function insertUrge(input: UrgeInput): Promise<Urge> {
  const { data, error } = await supabase.from('urges').insert(input).select(URGE_COLS).single();
  check(error);
  return data as Urge;
}
export async function fetchExperiments(): Promise<Experiment[]> {
  const { data, error } = await supabase.from('experiments').select(EXP_COLS).order('created_at', { ascending: false }).limit(100);
  check(error);
  return (data ?? []) as Experiment[];
}
export async function insertExperiment(input: ExperimentInput): Promise<Experiment> {
  const { data, error } = await supabase.from('experiments').insert({ note: null, ...input }).select(EXP_COLS).single();
  check(error);
  return data as Experiment;
}
export async function updateExperiment(id: string, status: ExperimentStatus): Promise<Experiment> {
  const { data, error } = await supabase.from('experiments').update({ status }).eq('id', id).select(EXP_COLS).single();
  check(error);
  return data as Experiment;
}

// ---- settings
export async function fetchPrefs(): Promise<unknown> {
  const { data, error } = await supabase.from('user_settings').select('prefs').maybeSingle();
  check(error);
  return (data as { prefs?: unknown } | null)?.prefs ?? null;
}
export async function upsertPrefs(userId: string, prefs: Prefs): Promise<void> {
  const { error } = await supabase
    .from('user_settings')
    .upsert({ user_id: userId, prefs, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  check(error);
}

// ---- tài khoản
/** Xóa tài khoản của chính mình và mọi dữ liệu (hàm delete_my_account trong schema.sql). */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.rpc('delete_my_account');
  check(error);
}

// ---- Trại cai nghiện (bảng detox_programs và detox_days, xem migration 20261204000000)
const DETOX_PROGRAM_COLS = 'tier, level, level_since, started_on, baseline_min';
export async function fetchDetoxProgram(): Promise<DetoxProgram | null> {
  const { data, error } = await supabase.from('detox_programs').select(DETOX_PROGRAM_COLS).maybeSingle();
  check(error);
  return (data ?? null) as DetoxProgram | null;
}
export async function upsertDetoxProgram(userId: string, row: DetoxProgram): Promise<DetoxProgram> {
  const { data, error } = await supabase
    .from('detox_programs')
    .upsert({ ...row, user_id: userId }, { onConflict: 'user_id' })
    .select(DETOX_PROGRAM_COLS)
    .single();
  check(error);
  return data as DetoxProgram;
}
export async function deleteDetoxProgram(userId: string): Promise<void> {
  const { error } = await supabase.from('detox_programs').delete().eq('user_id', userId);
  check(error);
}
export async function fetchDetoxDays(sinceDay: string): Promise<DetoxDay[]> {
  const { data, error } = await supabase
    .from('detox_days')
    .select('day, done, craving')
    .gte('day', sinceDay)
    .order('day', { ascending: false })
    .limit(400);
  check(error);
  return (data ?? []) as DetoxDay[];
}
export async function upsertDetoxDay(userId: string, row: DetoxDay): Promise<DetoxDay> {
  const { data, error } = await supabase
    .from('detox_days')
    .upsert({ ...row, user_id: userId }, { onConflict: 'user_id,day' })
    .select('day, done, craving')
    .single();
  check(error);
  return data as DetoxDay;
}
