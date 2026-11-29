import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useData } from '../../data/DataProvider';
import { formatClock } from '../../lib/format';
import {
  MAX_SESSION_SECONDS, TIMER_STORAGE_KEY, elapsedSeconds, markDistraction, markTabLeave, parseStoredTimer, pauseTimer,
  reconcileTimer, remainingSeconds, resumeTimer, startTimer,
} from '../../lib/timer';
import type { ActiveTimer, TimerStartInput } from '../../lib/timer';
import type { Outcome, TimeEntry } from '../../types';

/** Rời tab dưới 10 giây (xem nhanh một thứ) không tính là một lần rời. */
const MIN_LEAVE_MS = 10_000;

export interface FinishInput {
  outcome: Outcome | null;
  next_step: string;
}

interface TimerValue {
  timer: ActiveTimer | null;
  nowMs: number;
  lastLeaveSec: number | null;
  stale: boolean;
  dismissStale: () => void;
  start: (input: TimerStartInput) => void;
  pause: () => void;
  resume: () => void;
  distract: () => void;
  extend: (seconds: number) => void;
  discard: () => void;
  dismissLeave: () => void;
  finish: (input: FinishInput) => Promise<TimeEntry | null>;
}

const TimerContext = createContext<TimerValue | null>(null);

function readStored(): ActiveTimer | null {
  try {
    return parseStoredTimer(localStorage.getItem(TIMER_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const { addEntry, editPlanBlock, prefs, plan } = useData();
  const [timer, setTimer] = useState<ActiveTimer | null>(() => {
    const t = readStored();
    return t ? reconcileTimer(t, Date.now()).timer : null;
  });
  const [stale, setStale] = useState<boolean>(() => {
    const t = readStored();
    return t ? reconcileTimer(t, Date.now()).stale : false;
  });
  const timerRef = useRef<ActiveTimer | null>(timer);
  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastLeaveSec, setLastLeaveSec] = useState<number | null>(null);
  const finishing = useRef(false);
  const baseTitle = useRef(document.title);

  const running = timer !== null && timer.runningSince !== null;

  useEffect(() => {
    setNowMs(Date.now());
    if (!running) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    try {
      if (timer) localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timer));
      else localStorage.removeItem(TIMER_STORAGE_KEY);
    } catch {
      /* localStorage bị chặn: timer vẫn chạy trong bộ nhớ */
    }
  }, [timer]);

  // Đếm số lần rời tab đủ lâu trong lúc timer chạy. Chỉ ghi nhận, không trách móc.
  useEffect(() => {
    if (!running || !prefs.track_tab_leaves) return;
    let hiddenAt: number | null = null;
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        const away = Date.now() - hiddenAt;
        hiddenAt = null;
        if (away >= MIN_LEAVE_MS) {
          setTimer((prev) => (prev && prev.runningSince !== null ? markTabLeave(prev, away / 1000) : prev));
          setLastLeaveSec(Math.round(away / 1000));
        }
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [running, prefs.track_tab_leaves]);

  // Mở lại tab sau khi máy ngủ hoặc để qua đêm: dọn phiên bị bỏ quên, không tính thời gian đó là học.
  useEffect(() => {
    const onVisible = () => {
      const t = timerRef.current;
      if (document.visibilityState !== 'visible' || !t) return;
      const r = reconcileTimer(t, Date.now());
      if (r.stale) {
        setTimer(r.timer);
        setStale(true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    if (!timer) {
      document.title = baseTitle.current;
      return;
    }
    const rem = remainingSeconds(timer, nowMs);
    document.title = `${rem < 0 ? '+' : ''}${formatClock(Math.abs(rem))} Lịch học`;
  }, [timer, nowMs]);

  const start = useCallback((input: TimerStartInput) => {
    setLastLeaveSec(null);
    setTimer(startTimer(input, Date.now()));
  }, []);
  const pause = useCallback(() => setTimer((t) => (t ? pauseTimer(t, Date.now()) : t)), []);
  const resume = useCallback(() => setTimer((t) => (t ? resumeTimer(t, Date.now()) : t)), []);
  const distract = useCallback(() => setTimer((t) => (t ? markDistraction(t) : t)), []);
  const extend = useCallback(
    (seconds: number) => setTimer((t) => (t ? { ...t, plannedSeconds: t.plannedSeconds + seconds } : t)),
    [],
  );
  const discard = useCallback(() => {
    setStale(false);
    setLastLeaveSec(null);
    setTimer(null);
  }, []);
  const dismissLeave = useCallback(() => setLastLeaveSec(null), []);
  const dismissStale = useCallback(() => setStale(false), []);

  const finish = useCallback(
    async ({ outcome, next_step }: FinishInput) => {
      if (!timer || finishing.current) return null;
      finishing.current = true;
      try {
        const endMs = Date.now();
        const seconds = Math.min(MAX_SESSION_SECONDS, Math.max(1, elapsedSeconds(timer, endMs)));
        const note = next_step.trim().slice(0, 200);
        const entry = await addEntry({
          area_id: timer.area_id,
          project_id: timer.project_id,
          task_id: timer.task_id,
          started_at: timer.startedAt,
          ended_at: new Date(endMs).toISOString(),
          duration_seconds: seconds,
          outcome,
          next_step: note === '' ? null : note,
          planned_seconds: timer.plannedSeconds,
          distractions: timer.distractions,
          tab_leaves: timer.tabLeaves,
          plan_block_id: timer.plan_block_id,
          away_seconds: timer.awaySeconds,
          phone_state: timer.phone_state,
          phone_dnd: timer.phone_dnd,
        });
        if (!entry) return null; // giữ nguyên timer để không mất dữ liệu
        // Chỉ cập nhật khối nếu nó còn tồn tại (người dùng có thể đã xóa hoặc xếp lại tuần trong lúc học).
        if (timer.plan_block_id && plan.some((b) => b.id === timer.plan_block_id)) {
          const enough = seconds >= timer.plannedSeconds * 0.8;
          const done = outcome === 'done' || (outcome !== 'wandering' && enough);
          if (done) void editPlanBlock(timer.plan_block_id, { status: 'done' });
        }
        setStale(false);
        setLastLeaveSec(null);
        setTimer(null);
        return entry;
      } finally {
        finishing.current = false;
      }
    },
    [timer, addEntry, editPlanBlock, plan],
  );

  const value = useMemo<TimerValue>(
    () => ({ timer, nowMs, lastLeaveSec, stale, dismissStale, start, pause, resume, distract, extend, discard, dismissLeave, finish }),
    [timer, nowMs, lastLeaveSec, stale, dismissStale, start, pause, resume, distract, extend, discard, dismissLeave, finish],
  );
  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>;
}

export function useTimer(): TimerValue {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useTimer must be used inside TimerProvider');
  return ctx;
}
