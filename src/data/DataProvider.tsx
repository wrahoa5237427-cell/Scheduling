import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { useToast } from '../components/Toast';
import { useAuth } from '../features/auth/AuthProvider';
import { isAutoReplaceable, planHorizonEnd, settleCovered } from '../engine/missed';
import { addDays, parseISODate, todayISO, weekStartISO } from '../lib/dates';
import { newId, removeId, upsertFirst, upsertLast } from '../lib/optimistic';
import { DEFAULT_PREFS, normalizePrefs } from '../lib/prefs';
import { TIMER_STORAGE_KEY, activePlanBlockId } from '../lib/timer';
import type {
  Area, AreaInput, DayState, DriftDay, DriftLog, DriftLogInput, Experiment, ExperimentInput, ExperimentStatus,
  FixedBlock, FixedBlockInput, PlanBlock, PlanBlockInput, Prefs, Project, ProjectInput, ProjectStatus, Task,
  Countdown, CountdownInput, TaskInput, Thought, TimeEntry, TimeEntryInput, Urge, UrgeInput, WeeklyGoal,
} from '../types';
import * as api from './api';
import { readSnapshot, writeSnapshot } from './snapshot';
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
  synced: boolean; // đã tải dữ liệu thật từ máy chủ ít nhất một lần (khác với bản chụp hiện tạm)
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
  const [synced, setSynced] = useState(false);
  const lastLoadErrAt = useRef(0);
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

  // Bản mới nhất của vài danh sách, để các thao tác lạc quan đọc được mà không phải đổi danh sách phụ thuộc.
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const planRef = useRef(plan);
  planRef.current = plan;
  const dayStatesRef = useRef(dayStates);
  dayStatesRef.current = dayStates;
  const countdownsRef = useRef(countdowns);
  countdownsRef.current = countdowns;
  const thoughtsRef = useRef(thoughts);
  thoughtsRef.current = thoughts;
  const driftLogsRef = useRef(driftLogs);
  driftLogsRef.current = driftLogs;
  const driftDaysRef = useRef(driftDays);
  driftDaysRef.current = driftDays;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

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
        setSynced(true);
        setError(null);
      } catch (e) {
        if (silent) {
          // Đang có dữ liệu đã lưu trên màn hình: giữ nguyên, chỉ báo nhẹ và không quá một lần mỗi phút.
          if (Date.now() - lastLoadErrAt.current > 60_000) {
            lastLoadErrAt.current = Date.now();
            toast.error('Chưa làm mới được dữ liệu, đang hiển thị bản đã lưu. Sẽ thử lại khi bạn quay lại trang.');
          }
        } else {
          setError(errMsg(e));
          setStatus('error');
        }
      }
    },
    [toast],
  );

  // Có bản chụp lần trước thì hiện ngay (không còn khung xám), rồi tải lại ngầm để lấy dữ liệu mới nhất.
  useEffect(() => {
    const snap = userId ? readSnapshot(userId) : null;
    if (snap) {
      const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
      setAllAreas(list<Area>(snap.allAreas));
      setTasks(list<Task>(snap.tasks));
      setProjects(list<Project>(snap.projects));
      setEntries(list<TimeEntry>(snap.entries));
      setGoals(list<WeeklyGoal>(snap.goals));
      setFixedBlocks(list<FixedBlock>(snap.fixedBlocks));
      setPlan(list<PlanBlock>(snap.plan));
      setDayStates(list<DayState>(snap.dayStates));
      setThoughts(list<Thought>(snap.thoughts));
      setCountdowns(sortCountdowns(list<Countdown>(snap.countdowns)));
      setPrefs(normalizePrefs(snap.prefs));
      setDriftLogs(list<DriftLog>(snap.driftLogs));
      setDriftDays(list<DriftDay>(snap.driftDays));
      setUrges(list<Urge>(snap.urges));
      setExperiments(list<Experiment>(snap.experiments));
      setStatus('ready');
    }
    void load(snap !== null);
  }, [load, userId]);

  // Lưu bản chụp mới (gom các thay đổi liên tiếp) để lần mở sau hiện ngay.
  useEffect(() => {
    if (status !== 'ready' || !userId) return;
    const id = window.setTimeout(() => {
      writeSnapshot(userId, { allAreas, tasks, projects, entries, goals, fixedBlocks, plan, dayStates, thoughts, countdowns, prefs, driftLogs, driftDays, urges, experiments });
    }, 1500);
    return () => window.clearTimeout(id);
  }, [status, userId, allAreas, tasks, projects, entries, goals, fixedBlocks, plan, dayStates, thoughts, countdowns, prefs, driftLogs, driftDays, urges, experiments]);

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
      // Lạc quan: việc hiện ngay với đúng id sẽ lưu; máy chủ trả về thì thay bằng bản thật, lỗi thì bỏ đi.
      const id = newId();
      const temp: Task = { ...input, id, status: 'TODO', created_at: new Date().toISOString(), completed_at: null };
      setTasks((prev) => upsertFirst(prev, temp));
      const row = await guard('Không thêm được việc', () => api.insertTask(input, id));
      if (row) setTasks((prev) => upsertFirst(prev, row));
      else setTasks((prev) => removeId(prev, id));
      return row;
    },
    [guard],
  );
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const patchTask = useCallback(
    async (id: string, patch: Parameters<typeof api.updateTask>[1], label: string) => {
      // Cập nhật lạc quan: giao diện đổi ngay, máy chủ đồng bộ sau; lỗi thì hoàn lại như cũ.
      const before = tasksRef.current.find((t) => t.id === id);
      if (before) {
        const doneNow = patch.status === undefined ? before.completed_at : patch.status === 'DONE' ? new Date().toISOString() : null;
        setTasks((prev) => prev.map((t) => (t.id === id ? ({ ...t, ...patch, completed_at: doneNow } as Task) : t)));
      }
      const row = await guard(label, () => api.updateTask(id, patch));
      if (row) setTasks((prev) => prev.map((t) => (t.id === row.id ? row : t)));
      else if (before) setTasks((prev) => prev.map((t) => (t.id === id ? before : t)));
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
      const target = tasksRef.current.find((t) => t.id === id) ?? null;
      const touched = new Set(entriesRef.current.filter((e) => e.task_id === id).map((e) => e.id));
      // Lạc quan: việc biến mất ngay; lỗi thì đưa lại như cũ.
      setTasks((prev) => removeId(prev, id));
      if (touched.size > 0) setEntries((prev) => prev.map((e) => (touched.has(e.id) ? { ...e, task_id: null } : e)));
      const ok = await guard('Không xóa được việc', async () => {
        await api.deleteTask(id);
        return true;
      });
      if (!ok) {
        if (target) setTasks((prev) => upsertFirst(prev, target));
        if (touched.size > 0) setEntries((prev) => prev.map((e) => (touched.has(e.id) ? { ...e, task_id: id } : e)));
        return null;
      }
      return target;
    },
    [guard],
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
      // Việc có hạn được xếp tới 14 ngày, có thể sang tuần sau: xóa khối tự xếp cũ tới cùng mốc đó.
      const to = planHorizonEnd(fromDay, ws);
      const rows: (PlanBlockInput & { id: string })[] = blocks.map((b) => ({
        id: newId(),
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
      // Lạc quan: lịch mới hiện ngay; nếu lưu lỗi thì tải lại để về đúng dữ liệu trên máy chủ.
      // Khối đã được học phủ đủ nhưng còn ghi "chưa làm": lưu là đã xong TRƯỚC, nếu không việc xóa khối tự xếp sẽ xóa luôn chúng.
      const { settledIds } = settleCovered(planRef.current, entriesRef.current, todayISO());
      const settledSet = new Set(settledIds);
      setPlan((prev) => [
        ...prev.map((b) => (settledSet.has(b.id) ? { ...b, status: 'done' as const } : b)).filter((b) => !isAutoReplaceable(b, fromDay, to, keepId)),
        ...rows,
      ]);
      const inserted = await guard('Không lưu được kế hoạch tuần', async () => {
        await Promise.all(settledIds.map((id) => api.updatePlanBlock(id, { status: 'done' })));
        await api.deleteAutoPlanBlocks(fromDay, to, keepId);
        return rows.length > 0 ? await api.insertPlanBlocks(rows) : [];
      });
      if (!inserted) {
        void load(true);
        return false;
      }
      setPlan((prev) => inserted.reduce<PlanBlock[]>((acc, row) => upsertLast(acc, row), prev));
      return true;
    },
    [guard, load],
  );
  const addPlanBlock = useCallback(
    async (input: PlanBlockInput) => {
      const id = newId();
      setPlan((prev) => upsertLast(prev, { ...input, id }));
      const saved = await guard('Không thêm được khối học', () => api.insertPlanBlocks([{ ...input, id }]));
      if (saved) setPlan((prev) => saved.reduce<PlanBlock[]>((acc, row) => upsertLast(acc, row), prev));
      else setPlan((prev) => removeId(prev, id));
      return saved !== null;
    },
    [guard],
  );
  const editPlanBlock = useCallback(
    async (id: string, patch: Parameters<typeof api.updatePlanBlock>[1]) => {
      const before = planRef.current.find((b) => b.id === id) ?? null;
      if (before) setPlan((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
      const row = await guard('Không lưu được khối học', () => api.updatePlanBlock(id, patch));
      if (row) setPlan((prev) => upsertLast(prev, row));
      else if (before) setPlan((prev) => prev.map((b) => (b.id === id ? before : b)));
      return row !== null;
    },
    [guard],
  );
  const removePlanBlock = useCallback(
    async (id: string) => {
      const before = planRef.current.find((b) => b.id === id) ?? null;
      setPlan((prev) => removeId(prev, id));
      const ok = await guard('Không xóa được khối học', async () => {
        await api.deletePlanBlock(id);
        return true;
      });
      if (!ok && before) setPlan((prev) => upsertLast(prev, before));
      return ok === true;
    },
    [guard],
  );

  // ---- day state
  const setDayState = useCallback(
    async (patch: Partial<Omit<DayState, 'day'>>, day: string = today) => {
      const existing = dayStatesRef.current.find((d) => d.day === day) ?? null;
      const next: DayState = { ...(existing ?? { day, energy: null, rest: false, closed_at: null, next_step: null }), ...patch };
      const put = (r: DayState): void => setDayStates((prev) => [...prev.filter((d) => d.day !== r.day), r]);
      put(next); // lạc quan
      const row = await guard('Không lưu được trạng thái ngày', () => api.upsertDayState(userId, next));
      if (row) put(row);
      else if (existing) put(existing);
      else setDayStates((prev) => prev.filter((d) => d.day !== day));
      return row !== null;
    },
    [today, guard, userId],
  );

  // ---- thoughts
  const addThought = useCallback(
    async (body: string) => {
      const text = body.trim();
      if (!text) return false;
      const id = newId();
      setThoughts((prev) => upsertFirst(prev, { id, body: text, resolved: false, created_at: new Date().toISOString() }));
      const row = await guard('Không lưu được ý nghĩ', () => api.insertThought(text, id));
      if (row) setThoughts((prev) => upsertFirst(prev, row));
      else setThoughts((prev) => removeId(prev, id));
      return row !== null;
    },
    [guard],
  );
  const resolveThought = useCallback(
    async (id: string) => {
      const before = thoughtsRef.current.find((t) => t.id === id) ?? null;
      setThoughts((prev) => removeId(prev, id));
      const ok = await guard('Không cập nhật được ý nghĩ', async () => {
        await api.resolveThought(id);
        return true;
      });
      if (!ok && before) setThoughts((prev) => upsertFirst(prev, before));
      return ok === true;
    },
    [guard],
  );

  // ---- countdowns
  const createCountdown = useCallback(
    async (input: CountdownInput) => {
      const id = newId();
      const temp: Countdown = { ...input, id, done: false, created_at: new Date().toISOString() };
      setCountdowns((prev) => sortCountdowns(upsertLast(prev, temp)));
      const row = await guard('Không lưu được mốc đếm ngược', () => api.insertCountdown(input, id));
      if (row) setCountdowns((prev) => sortCountdowns(upsertLast(prev, row)));
      else setCountdowns((prev) => removeId(prev, id));
      return row;
    },
    [guard],
  );
  const editCountdown = useCallback(
    async (id: string, patch: Partial<CountdownInput> & { done?: boolean }) => {
      const before = countdownsRef.current.find((c) => c.id === id) ?? null;
      if (before) setCountdowns((prev) => sortCountdowns(prev.map((c) => (c.id === id ? { ...c, ...patch } : c))));
      const row = await guard('Không lưu được mốc đếm ngược', () => api.updateCountdown(id, patch));
      if (row) setCountdowns((prev) => sortCountdowns(upsertLast(prev, row)));
      else if (before) setCountdowns((prev) => sortCountdowns(prev.map((c) => (c.id === id ? before : c))));
      return row;
    },
    [guard],
  );
  const removeCountdown = useCallback(
    async (id: string) => {
      const before = countdownsRef.current.find((c) => c.id === id) ?? null;
      setCountdowns((prev) => removeId(prev, id));
      const ok = await guard('Không xóa được mốc đếm ngược', async () => {
        await api.deleteCountdown(id);
        return true;
      });
      if (!ok && before) setCountdowns((prev) => sortCountdowns(upsertLast(prev, before)));
      return ok === true;
    },
    [guard],
  );

  // ---- prefs
  const savePrefs = useCallback(
    async (patch: Partial<Prefs>) => {
      const before = prefsRef.current;
      const next = normalizePrefs({ ...before, ...patch });
      setPrefs(next); // lạc quan
      const ok = await guard('Không lưu được thiết lập', async () => {
        await api.upsertPrefs(userId, next);
        return true;
      });
      if (!ok) setPrefs(before);
      return ok === true;
    },
    [guard, userId],
  );

  // ---- lướt vô thức
  const addDrift = useCallback(
    async (input: DriftLogInput) => {
      const id = newId();
      setDriftLogs((prev) => upsertFirst(prev, { ...input, id }));
      const row = await guard('Không lưu được lần lướt', () => api.insertDriftLog(input, id));
      if (row) setDriftLogs((prev) => upsertFirst(prev, row));
      else setDriftLogs((prev) => removeId(prev, id));
      return row;
    },
    [guard],
  );
  const removeDrift = useCallback(
    async (id: string) => {
      const before = driftLogsRef.current.find((l) => l.id === id) ?? null;
      setDriftLogs((prev) => removeId(prev, id));
      const ok = await guard('Không xóa được lần lướt', async () => {
        await api.deleteDriftLog(id);
        return true;
      });
      if (!ok && before) setDriftLogs((prev) => upsertFirst(prev, before));
      return ok === true;
    },
    [guard],
  );
  const saveDriftDay = useCallback(
    async (day: string, minutes: number, pickups: number | null) => {
      const next: DriftDay = { day, minutes: Math.min(1440, Math.max(0, Math.round(minutes))), pickups };
      const before = driftDaysRef.current.find((d) => d.day === day) ?? null;
      const put = (r: DriftDay): void => setDriftDays((prev) => [...prev.filter((d) => d.day !== r.day), r]);
      put(next); // lạc quan
      const row = await guard('Không lưu được số liệu điện thoại', () => api.upsertDriftDay(userId, next));
      if (row) put(row);
      else if (before) put(before);
      else setDriftDays((prev) => prev.filter((d) => d.day !== day));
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
      status, synced, error, reload: () => load(false), userId,
      areas, allAreas, tasks, projects, entries, goals, fixedBlocks, plan, dayStates, restDays, thoughts, countdowns, prefs,
      today, weekStart, driftLogs, driftDays, urges, experiments,
      createAreas, editArea, createTask, editTask, setTaskDone, removeTask,
      createProject, editProject, removeProject, addEntry, removeEntry, saveGoals,
      addFixedBlocks, removeFixedBlock, loadPlanRange, replacePlan, addPlanBlock, editPlanBlock, removePlanBlock,
      setDayState, addThought, resolveThought, createCountdown, editCountdown, removeCountdown, savePrefs,
      addDrift, removeDrift, saveDriftDay, addUrge, startExperiment, finishExperiment, deleteAccount,
    }),
    [
      status, synced, error, load, userId, areas, allAreas, tasks, projects, entries, goals, fixedBlocks, plan, dayStates,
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
