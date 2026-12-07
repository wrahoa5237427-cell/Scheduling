import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { useToast } from '../components/Toast';
import { useAuth } from '../features/auth/AuthProvider';
import { addDays, parseISODate, todayISO, weekStartISO } from '../lib/dates';
import { DEFAULT_PREFS, normalizePrefs } from '../lib/prefs';
import { TIMER_STORAGE_KEY, activePlanBlockId } from '../lib/timer';
import type {
  Area, AreaInput, DayState, DriftDay, DriftLog, DriftLogInput, Experiment, ExperimentInput, ExperimentStatus,
  FixedBlock, FixedBlockInput, PlanBlock, PlanBlockInput, Prefs, Project, ProjectInput, ProjectStatus, Task,
  Countdown, CountdownInput, TaskInput, Thought, TimeEntry, TimeEntryInput, Urge, UrgeInput, WeeklyGoal,
} from '../types';
import * as api from './api';
import { sortCountdowns } from '../lib/countdown';

type LoadStatus = 'loading' | 'ready' | 'error';

export interface PlannedInput {
  day: string;
  start_min: number;
  end_min: number;
  area_id: string;
  task_id?: string | null;
  title?: string | null;
}

interface DataValue {
  status: LoadStatus;
  error: string | null;
  reload: () => Promise<void>;
  userId: string;
  areas: Area[]; // chưa lưu trữ
  allAreas: Area[];
  tasks: Task[];
  projects: Project[];
  entries: TimeEntry[]; // 8 tuần gần nhất
  goals: WeeklyGoal[];
  fixedBlocks: FixedBlock[];
  plan: PlanBlock[];
  dayStates: DayState[];
  restDays: ReadonlySet<string>;
  thoughts: Thought[];
  countdowns: Countdown[]; // chưa xong trước, theo hạn gần nhất
  prefs: Prefs;
  today: string;
  weekStart: string;
  driftLogs: DriftLog[]; // 60 ngày gần nhất
  driftDays: DriftDay[];
  urges: Urge[];
  experiments: Experiment[];
  createAreas: (inputs: AreaInput[]) => Promise<Area[]>;
  editArea: (id: string, patch: Partial<AreaInput> & { archived?: boolean }) => Promise<boolean>;
  createTask: (input: TaskInput) => Promise<Task | null>;
  editTask: (id: string, patch: Partial<TaskInput>) => Promise<boolean>;
  setTaskDone: (id: string, done: boolean) => Promise<boolean>;
  removeTask: (id: string) => Promise<Task | null>;
  createProject: (input: ProjectInput) => Promise<Project | null>;
  editProject: (
    id: string,
    patch: Partial<Pick<Project, 'name' | 'description'>> & { status?: ProjectStatus },
  ) => Promise<boolean>;
  removeProject: (id: string) => Promise<boolean>;
  addEntry: (input: TimeEntryInput) => Promise<TimeEntry | null>;
  removeEntry: (id: string) => Promise<boolean>;
  saveGoals: (rows: { area_id: string; target_minutes: number }[]) => Promise<boolean>;
  addFixedBlocks: (rows: FixedBlockInput[]) => Promise<boolean>;
  removeFixedBlock: (id: string) => Promise<boolean>;
  loadPlanRange: (from: string, to: string) => Promise<void>;
  replacePlan: (fromDay: string, blocks: PlannedInput[]) => Promise<boolean>;
  addPlanBlock: (input: PlanBlockInput) => Promise<boolean>;
  editPlanBlock: (
    id: string,
    patch: Partial<Pick<PlanBlock, 'start_min' | 'end_min' | 'area_id' | 'title' | 'status' | 'locked' | 'day'>>,
  ) => Promise<boolean>;
  removePlanBlock: (id: string) => Promise<boolean>;
  setDayState: (patch: Partial<Omit<DayState, 'day'>>, day?: string) => Promise<boolean>;
  addThought: (body: string) => Promise<boolean>;
  resolveThought: (id: string) => Promise<boolean>;
  createCountdown: (input: CountdownInput) => Promise<Countdown | null>;
  editCountdown: (id: string, patch: Partial<CountdownInput> & { done?: boolean }) => Promise<Countdown | null>;
  removeCountdown: (id: string) => Promise<boolean>;
  savePrefs: (patch: Partial<Prefs>) => Promise<boolean>;
  addDrift: (input: DriftLogInput) => Promise<DriftLog | null>;
  removeDrift: (id: string) => Promise<boolean>;
  saveDriftDay: (day: string, minutes: number, pickups: number | null) => Promise<boolean>;
  addUrge: (input: UrgeInput) => Promise<boolean>;
  startExperiment: (input: ExperimentInput) => Promise<boolean>;
  finishExperiment: (id: string, status: Exclude<ExperimentStatus, 'running'>) => Promise<boolean>;
  /** Xóa tài khoản và mọi dữ liệu của chính người dùng. Trả true nếu thành công. */
  deleteAccount: () => Promise<boolean>;
}

const DataContext = createContext<DataValue | null>(null);

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : 'Lỗi không xác định';
}

function mergeById<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const map = new Map(prev.map((x) => [x.id, x]));
  for (const x of next) map.set(x.id, x);
  return [...map.values()];
}

export function DataProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [allAreas, setAllAreas] = useState<Area[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [goals, setGoals] = useState<WeeklyGoal[]>([]);
  const [fixedBlocks, setFixedBlocks] = useState<FixedBlock[]>([]);
  const [plan, setPlan] = useState<PlanBlock[]>([]);
  const [dayStates, setDayStates] = useState<DayState[]>([]);
  const [thoughts, setThoughts] = useState<Thought[]>([]);
  const [countdowns, setCountdowns] = useState<Countdown[]>([]);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [driftLogs, setDriftLogs] = useState<DriftLog[]>([]);
  const [driftDays, setDriftDays] = useState<DriftDay[]>([]);
  const [urges, setUrges] = useState<Urge[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);

  // "Hôm nay" tự cập nhật nếu để tab mở qua nửa đêm.
  const [today, setToday] = useState(() => todayISO());
  useEffect(() => {
    const id = window.setInterval(() => {
      setToday((prev) => {
        const next = todayISO();
        return next === prev ? prev : next;
      });
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);
  const weekStart = useMemo(() => weekStartISO(parseISODate(today)), [today]);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) {
        setStatus('loading');
        setError(null);
      }
      try {
        const now = new Date();
        const ws = weekStartISO(now);
        const entriesSince = parseISODate(addDays(ws, -49)).toISOString();
        const sinceDay = addDays(todayISO(now), -60);
        const [a, t, p, e, g, fb, pb, ds, th, pr, dl, dd, ug, ex, cd] = await Promise.all([
          api.fetchAreas(),
          api.fetchTasks(),
          api.fetchProjects(),
          api.fetchTimeEntries(entriesSince),
          api.fetchGoals(),
          api.fetchFixedBlocks(),
          api.fetchPlanBlocks(addDays(ws, -14), addDays(ws, 27)),
          api.fetchDayStates(addDays(todayISO(now), -60)),
          api.fetchThoughts(),
          api.fetchPrefs(),
          api.fetchDriftLogs(sinceDay),
          api.fetchDriftDays(sinceDay),
          api.fetchUrges(sinceDay),
          api.fetchExperiments(),
          // Thiếu bảng countdowns (chưa chạy migration) thì chỉ mất tính năng đếm ngược, không làm hỏng cả app.
          api.fetchCountdowns().catch((): Countdown[] => []),
        ]);
        setAllAreas(a);
        setTasks(t);
        setProjects(p);
        setEntries(e);
        setGoals(g);
        setFixedBlocks(fb);
        setPlan(pb);
        setDayStates(ds);
        setThoughts(th);
        setPrefs(normalizePrefs(pr));
        setDriftLogs(dl);
        setDriftDays(dd);
        setUrges(ug);
        setExperiments(ex);
        setCountdowns(sortCountdowns(cd));
        setStatus('ready');
        setError(null);
      } catch (e) {
        if (silent) toast.error(`Không làm mới được dữ liệu: ${errMsg(e)}`);
        else {
          setError(errMsg(e));
          setStatus('error');
        }
      }
    },
    [toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Quay lại tab (hoặc mở từ thiết bị khác) thì làm mới âm thầm.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const guard = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
      try {
        return await fn();
      } catch (e) {
        toast.error(`${label}: ${errMsg(e)}`);
        return null;
      }
    },
    [toast],
  );

  const areas = useMemo(() => allAreas.filter((a) => !a.archived), [allAreas]);
  const restDays = useMemo<ReadonlySet<string>>(
    () => new Set(dayStates.filter((d) => d.rest).map((d) => d.day)),
    [dayStates],
  );

  // ---- areas
  const createAreas = useCallback(
    async (inputs: AreaInput[]) => {
      if (inputs.length === 0) return [];
      const base = allAreas.reduce((m, a) => Math.max(m, a.sort_order), 0);
      const rows = await guard('Không tạo được lĩnh vực', () =>
        api.insertAreas(inputs.map((i, idx) => ({ ...i, sort_order: base + idx + 1 }))),
      );
      if (!rows) return [];
      setAllAreas((prev) => mergeById(prev, rows));
      return rows;
    },
    [allAreas, guard],
  );
  const editArea = useCallback(
    async (id: string, patch: Partial<AreaInput> & { archived?: boolean }) => {
      const row = await guard('Không lưu được lĩnh vực', () => api.updateArea(id, patch));
      if (row) setAllAreas((prev) => prev.map((a) => (a.id === row.id ? row : a)));
      return row !== null;
    },
    [guard],
  );

  // ---- tasks
  const createTask = useCallback(
    async (input: TaskInput) => {
      const row = await guard('Không thêm được việc', () => api.insertTask(input));
      if (row) setTasks((prev) => [row, ...prev]);
      return row;
    },
    [guard],
  );
  const patchTask = useCallback(
    async (id: string, patch: Parameters<typeof api.updateTask>[1], label: string) => {
      const row = await guard(label, () => api.updateTask(id, patch));
      if (row) setTasks((prev) => prev.map((t) => (t.id === row.id ? row : t)));
      return row !== null;
    },
    [guard],
  );
  const editTask = useCallback(
    (id: string, patch: Partial<TaskInput>) => patchTask(id, patch, 'Không lưu được việc'),
    [patchTask],
  );
  const setTaskDone = useCallback(
    (id: string, done: boolean) =>
      patchTask(id, { status: done ? 'DONE' : 'TODO' }, 'Không cập nhật được trạng thái'),
    [patchTask],
  );
  const removeTask = useCallback(
    async (id: string) => {
      const target = tasks.find((t) => t.id === id) ?? null;
      const ok = await guard('Không xóa được việc', async () => {
        await api.deleteTask(id);
        return true;
      });
      if (!ok) return null;
      setTasks((prev) => prev.filter((t) => t.id !== id));
      setEntries((prev) => prev.map((e) => (e.task_id === id ? { ...e, task_id: null } : e)));
      return target;
    },
    [guard, tasks],
  );

  // ---- projects
  const createProject = useCallback(
    async (input: ProjectInput) => {
      const row = await guard('Không tạo được dự án', () => api.insertProject(input));
      if (row) setProjects((prev) => [row, ...prev]);
      return row;
    },
    [guard],
  );
  const editProject = useCallback(
    async (id: string, patch: Parameters<typeof api.updateProject>[1]) => {
      const row = await guard('Không lưu được dự án', () => api.updateProject(id, patch));
      if (row) setProjects((prev) => prev.map((p) => (p.id === row.id ? row : p)));
      return row !== null;
    },
    [guard],
  );
  const removeProject = useCallback(
    async (id: string) => {
      const ok = await guard('Không xóa được dự án', async () => {
        await api.deleteProject(id);
        return true;
      });
      if (!ok) return false;
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setTasks((prev) => prev.map((t) => (t.project_id === id ? { ...t, project_id: null } : t)));
      setEntries((prev) => prev.map((e) => (e.project_id === id ? { ...e, project_id: null } : e)));
      return true;
    },
    [guard],
  );

  // ---- entries
  const addEntry = useCallback(
    async (input: TimeEntryInput) => {
      const row = await guard('Không lưu được phiên học', () => api.insertTimeEntry(input));
      if (row) setEntries((prev) => [row, ...prev]);
      return row;
    },
    [guard],
  );
  const removeEntry = useCallback(
    async (id: string) => {
      const ok = await guard('Không xóa được phiên học', async () => {
        await api.deleteTimeEntry(id);
        return true;
      });
      if (ok) setEntries((prev) => prev.filter((e) => e.id !== id));
      return ok === true;
    },
    [guard],
  );

  // ---- goals
  const saveGoals = useCallback(
    async (rows: { area_id: string; target_minutes: number }[]) => {
      const saved = await guard('Không lưu được mục tiêu', () =>
        api.upsertGoals(
          userId,
          rows.map((r) => ({ ...r, week_start: weekStart })),
        ),
      );
      if (!saved) return false;
      setGoals((prev) => {
        const byKey = new Map(prev.map((g) => [`${g.area_id}|${g.week_start}`, g]));
        for (const g of saved) byKey.set(`${g.area_id}|${g.week_start}`, g);
        return [...byKey.values()];
      });
      return true;
    },
    [guard, userId, weekStart],
  );

  // ---- fixed blocks
  const addFixedBlocks = useCallback(
    async (rows: FixedBlockInput[]) => {
      if (rows.length === 0) return true;
      const saved = await guard('Không lưu được lịch cố định', () => api.insertFixedBlocks(rows));
      if (saved) setFixedBlocks((prev) => mergeById(prev, saved));
      return saved !== null;
    },
    [guard],
  );
  const removeFixedBlock = useCallback(
    async (id: string) => {
      const ok = await guard('Không xóa được mục lịch cố định', async () => {
        await api.deleteFixedBlock(id);
        return true;
      });
      if (ok) setFixedBlocks((prev) => prev.filter((b) => b.id !== id));
      return ok === true;
    },
    [guard],
  );

  // ---- plan
  const loadPlanRange = useCallback(
    async (from: string, to: string) => {
      const rows = await guard('Không tải được kế hoạch', () => api.fetchPlanBlocks(from, to));
      if (rows) setPlan((prev) => mergeById(prev, rows));
    },
    [guard],
  );
  const replacePlan = useCallback(
    async (fromDay: string, blocks: PlannedInput[]) => {
      const ws = weekStartISO(parseISODate(fromDay));
      const we = addDays(ws, 6);
      // Việc có hạn được xếp tới 14 ngày, có thể sang tuần sau: xóa khối tự xếp cũ tới cùng mốc đó.
      const to = addDays(fromDay, 13) > we ? addDays(fromDay, 13) : we;
      const rows: PlanBlockInput[] = blocks.map((b) => ({
        day: b.day,
        start_min: b.start_min,
        end_min: b.end_min,
        area_id: b.area_id,
        task_id: b.task_id ?? null,
        title: b.title ? b.title.slice(0, 120) : null, // bảng plan_blocks chỉ cho tối đa 120 ký tự
        status: 'planned',
        source: 'auto',
        locked: false,
      }));
      let keepId: string | null = null;
      try {
        keepId = activePlanBlockId(localStorage.getItem(TIMER_STORAGE_KEY));
      } catch {
        /* localStorage bị chặn: coi như không có timer */
      }
      const inserted = await guard('Không lưu được kế hoạch tuần', async () => {
        await api.deleteAutoPlanBlocks(fromDay, to, keepId);
        return rows.length > 0 ? await api.insertPlanBlocks(rows) : [];
      });
      if (!inserted) {
        void load(true);
        return false;
      }
      setPlan((prev) => [
        ...prev.filter(
          (b) => b.id === keepId || !(b.source === 'auto' && !b.locked && b.status === 'planned' && b.day >= fromDay && b.day <= to),
        ),
        ...inserted,
      ]);
      return true;
    },
    [guard, load],
  );
  const addPlanBlock = useCallback(
    async (input: PlanBlockInput) => {
      const saved = await guard('Không thêm được khối học', () => api.insertPlanBlocks([input]));
      if (saved) setPlan((prev) => mergeById(prev, saved));
      return saved !== null;
    },
    [guard],
  );
  const editPlanBlock = useCallback(
    async (id: string, patch: Parameters<typeof api.updatePlanBlock>[1]) => {
      const row = await guard('Không lưu được khối học', () => api.updatePlanBlock(id, patch));
      if (row) setPlan((prev) => prev.map((b) => (b.id === row.id ? row : b)));
      return row !== null;
    },
    [guard],
  );
  const removePlanBlock = useCallback(
    async (id: string) => {
      const ok = await guard('Không xóa được khối học', async () => {
        await api.deletePlanBlock(id);
        return true;
      });
      if (ok) setPlan((prev) => prev.filter((b) => b.id !== id));
      return ok === true;
    },
    [guard],
  );

  // ---- day state
  const setDayState = useCallback(
    async (patch: Partial<Omit<DayState, 'day'>>, day: string = today) => {
      const current = dayStates.find((d) => d.day === day) ?? {
        day,
        energy: null,
        rest: false,
        closed_at: null,
        next_step: null,
      };
      const row = await guard('Không lưu được trạng thái ngày', () =>
        api.upsertDayState(userId, { ...current, ...patch }),
      );
      if (row) setDayStates((prev) => [...prev.filter((d) => d.day !== row.day), row]);
      return row !== null;
    },
    [dayStates, today, guard, userId],
  );

  // ---- thoughts
  const addThought = useCallback(
    async (body: string) => {
      const text = body.trim();
      if (!text) return false;
      const row = await guard('Không lưu được ý nghĩ', () => api.insertThought(text));
      if (row) setThoughts((prev) => [row, ...prev]);
      return row !== null;
    },
    [guard],
  );
  const resolveThought = useCallback(
    async (id: string) => {
      const ok = await guard('Không cập nhật được ý nghĩ', async () => {
        await api.resolveThought(id);
        return true;
      });
      if (ok) setThoughts((prev) => prev.filter((t) => t.id !== id));
      return ok === true;
    },
    [guard],
  );

  // ---- countdowns
  const createCountdown = useCallback(
    async (input: CountdownInput) => {
      const row = await guard('Không lưu được mốc đếm ngược', () => api.insertCountdown(input));
      if (row) setCountdowns((prev) => sortCountdowns([...prev, row]));
      return row;
    },
    [guard],
  );
  const editCountdown = useCallback(
    async (id: string, patch: Partial<CountdownInput> & { done?: boolean }) => {
      const row = await guard('Không lưu được mốc đếm ngược', () => api.updateCountdown(id, patch));
      if (row) setCountdowns((prev) => sortCountdowns(prev.map((c) => (c.id === row.id ? row : c))));
      return row;
    },
    [guard],
  );
  const removeCountdown = useCallback(
    async (id: string) => {
      const ok = await guard('Không xóa được mốc đếm ngược', async () => {
        await api.deleteCountdown(id);
        return true;
      });
      if (ok) setCountdowns((prev) => prev.filter((c) => c.id !== id));
      return ok === true;
    },
    [guard],
  );

  // ---- prefs
  const savePrefs = useCallback(
    async (patch: Partial<Prefs>) => {
      const next = normalizePrefs({ ...prefs, ...patch });
      const ok = await guard('Không lưu được thiết lập', async () => {
        await api.upsertPrefs(userId, next);
        return true;
      });
      if (ok) setPrefs(next);
      return ok === true;
    },
    [guard, prefs, userId],
  );

  // ---- lướt vô thức
  const addDrift = useCallback(
    async (input: DriftLogInput) => {
      const row = await guard('Không lưu được lần lướt', () => api.insertDriftLog(input));
      if (row) setDriftLogs((prev) => [row, ...prev]);
      return row;
    },
    [guard],
  );
  const removeDrift = useCallback(
    async (id: string) => {
      const ok = await guard('Không xóa được lần lướt', async () => {
        await api.deleteDriftLog(id);
        return true;
      });
      if (ok) setDriftLogs((prev) => prev.filter((l) => l.id !== id));
      return ok === true;
    },
    [guard],
  );
  const saveDriftDay = useCallback(
    async (day: string, minutes: number, pickups: number | null) => {
      const row = await guard('Không lưu được số liệu điện thoại', () =>
        api.upsertDriftDay(userId, { day, minutes: Math.min(1440, Math.max(0, Math.round(minutes))), pickups }),
      );
      if (row) setDriftDays((prev) => [...prev.filter((d) => d.day !== row.day), row]);
      return row !== null;
    },
    [guard, userId],
  );
  const addUrge = useCallback(
    async (input: UrgeInput) => {
      const row = await guard('Không ghi được lần bấm Khoan đã', () => api.insertUrge(input));
      if (row) setUrges((prev) => [row, ...prev]);
      return row !== null;
    },
    [guard],
  );
  const startExperiment = useCallback(
    async (input: ExperimentInput) => {
      const row = await guard('Không bắt đầu được thử nghiệm', () => api.insertExperiment(input));
      if (row) setExperiments((prev) => [row, ...prev]);
      return row !== null;
    },
    [guard],
  );
  const finishExperiment = useCallback(
    async (id: string, status: Exclude<ExperimentStatus, 'running'>) => {
      const row = await guard('Không cập nhật được thử nghiệm', () => api.updateExperiment(id, status));
      if (row) setExperiments((prev) => prev.map((x) => (x.id === row.id ? row : x)));
      return row !== null;
    },
    [guard],
  );

  const deleteAccount = useCallback(async () => {
    const ok = await guard('Không xóa được tài khoản', async () => {
      await api.deleteMyAccount();
      return true;
    });
    return ok === true;
  }, [guard]);

  const value = useMemo<DataValue>(
    () => ({
      status, error, reload: () => load(false), userId,
      areas, allAreas, tasks, projects, entries, goals, fixedBlocks, plan, dayStates, restDays, thoughts, countdowns, prefs,
      today, weekStart, driftLogs, driftDays, urges, experiments,
      createAreas, editArea, createTask, editTask, setTaskDone, removeTask,
      createProject, editProject, removeProject, addEntry, removeEntry, saveGoals,
      addFixedBlocks, removeFixedBlock, loadPlanRange, replacePlan, addPlanBlock, editPlanBlock, removePlanBlock,
      setDayState, addThought, resolveThought, createCountdown, editCountdown, removeCountdown, savePrefs,
      addDrift, removeDrift, saveDriftDay, addUrge, startExperiment, finishExperiment, deleteAccount,
    }),
    [
      status, error, load, userId, areas, allAreas, tasks, projects, entries, goals, fixedBlocks, plan, dayStates,
      restDays, thoughts, countdowns, prefs, today, weekStart, createAreas, editArea, createTask, editTask, setTaskDone,
      removeTask, createProject, editProject, removeProject, addEntry, removeEntry, saveGoals, addFixedBlocks,
      removeFixedBlock, loadPlanRange, replacePlan, addPlanBlock, editPlanBlock, removePlanBlock, setDayState,
      addThought, resolveThought, createCountdown, editCountdown, removeCountdown, savePrefs, driftLogs, driftDays, urges, experiments,
      addDrift, removeDrift, saveDriftDay, addUrge, startExperiment, finishExperiment, deleteAccount,
    ],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
