import type { AreaId, PhoneState } from '../types.ts';

/** Khóa có phiên bản: đổi cấu trúc dữ liệu thì tăng số phiên bản, dữ liệu cũ bị bỏ qua an toàn. */
export const TIMER_STORAGE_KEY = 'lichhoc:v2:timer';

/** Timer đang chạy/tạm dừng, lưu ở localStorage để reload trang không mất. */
export interface ActiveTimer {
  area_id: AreaId;
  project_id: string | null;
  task_id: string | null;
  plan_block_id: string | null;
  title: string | null;
  cue: string | null; // bước đầu tiên / tín hiệu quay lại
  startedAt: string; // ISO, lúc bấm Start lần đầu
  plannedSeconds: number;
  accumulatedMs: number; // thời gian đã chạy trước các lần pause
  runningSince: number | null; // epoch ms; null = đang pause
  distractions: number;
  tabLeaves: number;
  awaySeconds: number; // tổng số giây rời tab (các lần đủ lâu)
  phone_state: PhoneState | null;
  phone_dnd: boolean;
}

export interface TimerStartInput {
  area_id: AreaId;
  project_id: string | null;
  task_id: string | null;
  plan_block_id: string | null;
  title: string | null;
  cue: string | null;
  plannedSeconds: number;
  phone_state?: PhoneState | null;
  phone_dnd?: boolean;
}

export const PHONE_STATES: readonly PhoneState[] = ['other_room', 'bag', 'desk', 'near'];

export function startTimer(input: TimerStartInput, nowMs: number): ActiveTimer {
  return {
    ...input,
    phone_state: input.phone_state ?? null,
    phone_dnd: input.phone_dnd ?? false,
    startedAt: new Date(nowMs).toISOString(),
    accumulatedMs: 0,
    runningSince: nowMs,
    distractions: 0,
    tabLeaves: 0,
    awaySeconds: 0,
  };
}

export function elapsedSeconds(t: ActiveTimer, nowMs: number): number {
  const running = t.runningSince === null ? 0 : Math.max(0, nowMs - t.runningSince);
  return Math.floor((t.accumulatedMs + running) / 1000);
}

/** Số giây còn lại so với dự định; âm nghĩa là đã quá giờ dự định. */
export function remainingSeconds(t: ActiveTimer, nowMs: number): number {
  return t.plannedSeconds - elapsedSeconds(t, nowMs);
}

export function pauseTimer(t: ActiveTimer, nowMs: number): ActiveTimer {
  if (t.runningSince === null) return t;
  return { ...t, accumulatedMs: t.accumulatedMs + Math.max(0, nowMs - t.runningSince), runningSince: null };
}

export function resumeTimer(t: ActiveTimer, nowMs: number): ActiveTimer {
  if (t.runningSince !== null) return t;
  return { ...t, runningSince: nowMs };
}

export function markDistraction(t: ActiveTimer): ActiveTimer {
  return { ...t, distractions: t.distractions + 1 };
}

/** Ghi một lần rời tab đủ lâu, kèm số giây đã rời (giới hạn 24 giờ cho mỗi lần). */
export function markTabLeave(t: ActiveTimer, awaySec = 0): ActiveTimer {
  const add = Number.isFinite(awaySec) ? Math.min(86400, Math.max(0, Math.round(awaySec))) : 0;
  return { ...t, tabLeaves: t.tabLeaves + 1, awaySeconds: (t.awaySeconds ?? 0) + add };
}

/** Mã khối kế hoạch của timer đang lưu (nếu có), để các thao tác xếp lại tuần không xóa khối đang học. */
export function activePlanBlockId(raw: string | null): string | null {
  return parseStoredTimer(raw)?.plan_block_id ?? null;
}

const isStrOrNull = (v: unknown): boolean => v === null || typeof v === 'string';
const isCount = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Đọc & kiểm tra dữ liệu lưu trữ; trả null nếu hỏng. */
export function parseStoredTimer(raw: string | null): ActiveTimer | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ActiveTimer>;
    const ok =
      typeof v.area_id === 'string' &&
      v.area_id.length > 0 &&
      typeof v.startedAt === 'string' &&
      !Number.isNaN(Date.parse(v.startedAt)) &&
      typeof v.plannedSeconds === 'number' &&
      v.plannedSeconds > 0 &&
      typeof v.accumulatedMs === 'number' &&
      v.accumulatedMs >= 0 &&
      (v.runningSince === null || typeof v.runningSince === 'number') &&
      isStrOrNull(v.project_id) &&
      isStrOrNull(v.task_id) &&
      isStrOrNull(v.plan_block_id) &&
      isStrOrNull(v.title) &&
      isStrOrNull(v.cue) &&
      isCount(v.distractions) &&
      isCount(v.tabLeaves);
    if (!ok) return null;
    // Dữ liệu lưu từ bản cũ chưa có ba trường mới: điền giá trị mặc định thay vì bỏ phiên đang chạy.
    const phone = (PHONE_STATES as readonly unknown[]).includes(v.phone_state) ? (v.phone_state as PhoneState) : null;
    return {
      ...(v as ActiveTimer),
      awaySeconds: isCount(v.awaySeconds) ? (v.awaySeconds as number) : 0,
      phone_state: phone,
      phone_dnd: v.phone_dnd === true,
    };
  } catch {
    return null;
  }
}

/** Phiên chạy quá lâu so với dự định coi như bị bỏ quên (mở máy qua đêm, quên tắt). */
export const STALE_GRACE_SECONDS = 2 * 3600;
export const MAX_SESSION_SECONDS = 24 * 3600;

/**
 * Nếu timer đang chạy mà đã vượt xa thời lượng dự định, tạm dừng nó ở mốc "dự định + 10 phút" thay vì để
 * thời gian bỏ quên bị tính là thời gian học. Trả về stale = true để giao diện báo cho người dùng.
 */
export function reconcileTimer(t: ActiveTimer, nowMs: number): { timer: ActiveTimer; stale: boolean } {
  if (t.runningSince === null) return { timer: t, stale: false };
  const limit = Math.max(t.plannedSeconds * 3, t.plannedSeconds + STALE_GRACE_SECONDS);
  if (elapsedSeconds(t, nowMs) <= limit) return { timer: t, stale: false };
  return { timer: { ...t, accumulatedMs: (t.plannedSeconds + 600) * 1000, runningSince: null }, stale: true };
}
