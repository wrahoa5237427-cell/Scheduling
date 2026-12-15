import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../../components/Toast';
import * as api from '../../data/api';
import { useData } from '../../data/DataProvider';
import { moveLevel, startProgram, taskDoneOn } from '../../engine/detox';
import { taskById } from '../../engine/detoxCatalog';
import { addDays } from '../../lib/dates';
import type { DetoxDay, DetoxLevel, DetoxProgram, DetoxTier } from '../../types';

export type DetoxStatus = 'loading' | 'ready' | 'unavailable' | 'error';

const HISTORY_DAYS = 120;

// Bản chụp nằm cùng tiền tố với bản chụp dữ liệu chính (lichhoc:snap:) nên bị xóa khi đăng xuất.
const cacheKey = (userId: string): string => `lichhoc:snap:detox:${userId}`;
interface Cache {
  program: DetoxProgram | null;
  days: DetoxDay[];
}
function readCache(userId: string): Cache | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Cache>;
    return Array.isArray(v.days) ? { program: v.program ?? null, days: v.days } : null;
  } catch {
    return null;
  }
}
function writeCache(userId: string, c: Cache): void {
    try {
      localStorage.setItem(cacheKey(userId), JSON.stringify(c));
    } catch {
      /* bỏ qua */
    }
}

/** Bảng chưa được tạo (migration chưa chạy). Không phải lỗi mạng nên không báo lỗi đỏ. */
export function isMissingTable(message: string): boolean {
  return /detox_(programs|days)/i.test(message) && /(does not exist|schema cache|could not find the table|relation)/i.test(message);
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function putDay(list: readonly DetoxDay[], row: DetoxDay): DetoxDay[] {
  return [...list.filter((d) => d.day !== row.day), row];
}

/**
 * Dữ liệu và thao tác của Trại cai nghiện. Tách khỏi DataProvider vì chỉ trang này dùng và bảng có thể chưa tồn tại.
 * Thao tác lạc quan: giao diện đổi ngay, lỗi thì hoàn lại.
 */
export function useDetox() {
  const { userId, today, urges } = useData();
  const toast = useToast();
  const [status, setStatus] = useState<DetoxStatus>(() => (readCache(userId) ? 'ready' : 'loading'));
  const [error, setError] = useState<string | null>(null);
  const [program, setProgram] = useState<DetoxProgram | null>(() => readCache(userId)?.program ?? null);
  const [days, setDays] = useState<DetoxDay[]>(() => readCache(userId)?.days ?? []);
  const programRef = useRef(program);
  programRef.current = program;
  const daysRef = useRef(days);
  daysRef.current = days;

  useEffect(() => {
    if (status === 'ready') writeCache(userId, { program, days: days.slice(0, HISTORY_DAYS) });
  }, [status, program, days, userId]);

  const urgeDays = useMemo(() => new Set(urges.map((u) => u.day)), [urges]);
  const urgeDaysRef = useRef(urgeDays);
  urgeDaysRef.current = urgeDays;

  const load = useCallback(async () => {
    try {
      const [p, d] = await Promise.all([api.fetchDetoxProgram(), api.fetchDetoxDays(addDays(today, -HISTORY_DAYS))]);
      setProgram(p);
      setDays(d);
      setError(null);
      setStatus('ready');
    } catch (e) {
      const msg = errText(e);
      if (isMissingTable(msg)) setStatus('unavailable');
      else {
        setError(msg);
        setStatus('error');
      }
    }
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  const fail = useCallback((what: string, e: unknown) => toast.error(`${what}: ${errText(e)}`), [toast]);

  const saveProgram = useCallback(
    async (next: DetoxProgram, what: string): Promise<boolean> => {
      const before = programRef.current;
      setProgram(next);
      try {
        setProgram(await api.upsertDetoxProgram(userId, next));
        return true;
      } catch (e) {
        setProgram(before);
        fail(what, e);
        return false;
      }
    },
    [userId, fail],
  );

  const start = useCallback(
    (tier: DetoxTier, baselineMin: number | null) => saveProgram(startProgram({ tier, today, baselineMin }), 'Không bắt đầu được chương trình'),
    [saveProgram, today],
  );

  const changeLevel = useCallback(
    async (level: DetoxLevel): Promise<boolean> => {
      const p = programRef.current;
      if (!p || p.level === level) return false;
      return saveProgram(moveLevel(p, level, today), 'Không đổi được cấp');
    },
    [saveProgram, today],
  );

  const stop = useCallback(async (): Promise<boolean> => {
    const before = programRef.current;
    setProgram(null);
    try {
      await api.deleteDetoxProgram(userId);
      return true;
    } catch (e) {
      setProgram(before);
      fail('Không dừng được chương trình', e);
      return false;
    }
  }, [userId, fail]);

  /** Ghi các dòng ngày đã đổi; lỗi thì trả danh sách ngày về như cũ. */
  const writeDays = useCallback(
    async (changes: DetoxDay[], what: string): Promise<boolean> => {
      const before = daysRef.current;
      setDays((prev) => changes.reduce<DetoxDay[]>((acc, row) => putDay(acc, row), prev));
      try {
        await Promise.all(changes.map((row) => api.upsertDetoxDay(userId, row)));
        return true;
      } catch (e) {
        setDays(before);
        fail(what, e);
        return false;
      }
    },
    [userId, fail],
  );

  /**
   * Tích hoặc bỏ tích một nhiệm vụ. Việc hằng ngày đổi trong dòng của hôm nay. Việc làm một lần tính từ ngày tích đầu tiên,
   * nên bỏ tích phải gỡ nó khỏi mọi dòng đã có, nếu không nó vẫn hiện là đã xong.
   */
  const toggleTask = useCallback(
    async (taskId: string): Promise<boolean> => {
      const prog = programRef.current;
      const task = taskById(taskId);
      if (!prog || !task || task.auto) return false;
      const cur = daysRef.current;
      const doneNow = taskDoneOn(task, today, { program: prog, days: cur, urgeDays: urgeDaysRef.current });
      let changes: DetoxDay[];
      if (task.kind === 'setup' && doneNow) {
        changes = cur.filter((d) => d.done.includes(taskId)).map((d) => ({ ...d, done: d.done.filter((x) => x !== taskId) }));
      } else {
        const row = cur.find((d) => d.day === today) ?? { day: today, done: [], craving: null };
        const done = doneNow ? row.done.filter((x) => x !== taskId) : row.done.includes(taskId) ? row.done : [...row.done, taskId];
        changes = [{ ...row, done }];
      }
      if (changes.length === 0) return false;
      return writeDays(changes, 'Không lưu được việc đã làm');
    },
    [today, writeDays],
  );

  const setCraving = useCallback(
    async (value: number | null): Promise<boolean> => {
      const row = daysRef.current.find((d) => d.day === today) ?? { day: today, done: [], craving: null };
      return writeDays([{ ...row, craving: value }], 'Không lưu được check-in');
    },
    [today, writeDays],
  );

  return { status, error, program, days, urgeDays, today, reload: load, start, changeLevel, stop, toggleTask, setCraving };
}
