/**
 * Bản chụp dữ liệu lần trước, lưu trong trình duyệt để lần mở sau hiện ngay mà không phải chờ khung xám.
 * Dữ liệu thật vẫn được tải lại ngầm ngay sau đó và thay thế bản chụp.
 * Bị xóa khi đăng xuất. Không bao giờ được tin hơn dữ liệu từ máy chủ.
 */
const PREFIX = 'lichhoc:snap:';
const VERSION = 1;
const MAX_AGE_MS = 14 * 86_400_000;
const MAX_CHARS = 1_500_000; // quá lớn thì thôi, tránh làm đầy bộ nhớ trình duyệt

interface Stored {
  v: number;
  savedAt: number;
  data: Record<string, unknown>;
}

export function readSnapshot(userId: string): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(PREFIX + userId);
    if (!raw) return null;
    const s = JSON.parse(raw) as Stored;
    if (s.v !== VERSION || typeof s.savedAt !== 'number' || Date.now() - s.savedAt > MAX_AGE_MS) return null;
    return s.data && typeof s.data === 'object' ? s.data : null;
  } catch {
    return null;
  }
}

export function writeSnapshot(userId: string, data: Record<string, unknown>): void {
  try {
    const raw = JSON.stringify({ v: VERSION, savedAt: Date.now(), data } satisfies Stored);
    if (raw.length > MAX_CHARS) localStorage.removeItem(PREFIX + userId);
    else localStorage.setItem(PREFIX + userId, raw);
  } catch {
    /* hết chỗ hoặc bị chặn: bỏ qua, web vẫn chạy bình thường */
  }
}

/** Xóa mọi bản chụp (khi đăng xuất, xóa tài khoản hoặc đổi người dùng). */
export function clearSnapshots(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    /* bỏ qua */
  }
}
