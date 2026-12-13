/**
 * Các phép biến đổi danh sách dùng cho cập nhật lạc quan (đổi giao diện trước, máy chủ xác nhận sau).
 * Dùng upsert thay vì map: nếu lúc đó một lần tải lại ngầm đã xóa mất hàng tạm thì kết quả thật vẫn được thêm lại.
 */
export function upsertFirst<T extends { id: string }>(list: readonly T[], row: T): T[] {
  return list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? row : x)) : [row, ...list];
}

export function upsertLast<T extends { id: string }>(list: readonly T[], row: T): T[] {
  return list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row];
}

export function removeId<T extends { id: string }>(list: readonly T[], id: string): T[] {
  return list.filter((x) => x.id !== id);
}

/** UUID v4 sinh ở trình duyệt, để hàng lạc quan có ngay đúng id mà máy chủ sẽ lưu. */
export function newId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
