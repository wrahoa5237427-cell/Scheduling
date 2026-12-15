/**
 * Sau mỗi lần deploy, tên file JS đổi mã băm và file cũ biến mất. Cửa sổ đang mở bản cũ (nhất là app cài trên máy)
 * sẽ lỗi "Failed to fetch dynamically imported module" khi bấm sang trang chưa tải. Cách xử lý: tự tải lại đúng một lần.
 */
export function isChunkError(e: unknown): boolean {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /dynamically imported module|Importing a module script failed|Loading chunk .* failed|Unable to preload CSS/i.test(m);
}

/** Chỉ tải lại nếu lần trước cách đây hơn 15 giây, để không lặp vô hạn khi lỗi không phải do bản cũ. */
export function shouldReload(lastAt: number, now: number): boolean {
  return !Number.isFinite(lastAt) || now - lastAt > 15_000;
}

const KEY = 'lichhoc:chunk-reload';

export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (!shouldReload(last, Date.now())) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* sessionStorage bị chặn: vẫn thử tải lại một lần */
  }
  window.location.reload();
  return true;
}
