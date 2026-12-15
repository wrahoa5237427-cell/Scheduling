import { Suspense, lazy } from 'react';
import { useData } from '../../data/DataProvider';

// Tải riêng: danh mục nghiên cứu khá nặng, không nên nằm trong gói chính của mọi người.
const Card = lazy(() => import('./DetoxTodayCard').then((m) => ({ default: m.DetoxTodayCard })));

/** Đã từng có chương trình trên máy này thì chừa sẵn chỗ cho thẻ, để trang không bị đẩy xuống khi thẻ hiện ra. */
function hadProgram(userId: string): boolean {
  try {
    const raw = localStorage.getItem(`lichhoc:snap:detox:${userId}`);
    return raw !== null && (JSON.parse(raw) as { program?: unknown }).program != null;
  } catch {
    return false;
  }
}

export function DetoxSlot() {
  const { userId } = useData();
  return (
    <Suspense fallback={hadProgram(userId) ? <div className="dtx-today dtx-today-ph" aria-hidden="true" /> : null}>
      <Card />
    </Suspense>
  );
}
