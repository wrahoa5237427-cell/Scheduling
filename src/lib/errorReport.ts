// Gửi báo lỗi kỹ thuật về bảng client_errors để chủ web biết khi có lỗi. Không kèm nội dung người dùng nhập.
// Chỉ người đã đăng nhập mới gửi được (RLS), mỗi lần mở trang gửi tối đa vài báo lỗi khác nhau.
import { isConfigured, supabase } from './supabase';

const MAX_PER_LOAD = 5;
const seen = new Set<string>();
let sent = 0;

/** Lỗi do tiện ích trình duyệt hoặc vô hại, không đáng báo. */
function isNoise(message: string, filename?: string): boolean {
  if (/ResizeObserver loop/i.test(message)) return true;
  if (message === 'Script error.' || message === 'Script error') return true;
  if (filename && !filename.startsWith(window.location.origin)) return true;
  return false;
}

/** Không bao giờ ném lỗi ra ngoài: báo lỗi mà gây thêm lỗi thì vô nghĩa. */
export async function reportError(error: unknown, extra?: string, filename?: string): Promise<void> {
  try {
    if (!isConfigured || sent >= MAX_PER_LOAD) return;
    const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Lỗi không rõ');
    const message = (err.message || 'Lỗi không rõ').slice(0, 500);
    if (isNoise(message, filename)) return;
    const key = `${message}|${(err.stack ?? '').slice(0, 200)}`;
    if (seen.has(key)) return;
    seen.add(key);
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    sent += 1;
    const stack = [err.stack, extra].filter(Boolean).join('\n').slice(0, 4000);
    await supabase.from('client_errors').insert({
      message,
      stack: stack || null,
      path: window.location.pathname.slice(0, 200),
      ua: navigator.userAgent.slice(0, 300),
    });
  } catch {
    // Im lặng.
  }
}

let installed = false;

/** Bắt lỗi chưa được xử lý và promise bị từ chối trên toàn trang. Gọi một lần khi khởi động. */
export function installErrorReporting(): void {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (e) => void reportError(e.error ?? e.message, undefined, e.filename));
  window.addEventListener('unhandledrejection', (e) => void reportError(e.reason));
}
