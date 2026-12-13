/**
 * Dấu vân tay của một giá trị: cùng nội dung thì ra cùng chuỗi, bất kể thứ tự khóa của đối tượng.
 * Dùng để biết dữ liệu đầu vào của bộ xếp lịch đã đổi chưa (không dùng cho bảo mật).
 */
function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}

export function stableHash(value: unknown): string {
  const s = canonical(value);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
}
