import { useEffect, useRef } from 'react';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { minutesOfDay } from '../../engine/time';
import { usePlanPreview } from '../week/usePlanPreview';

const key = (day: string): string => `lichhoc:autoplan:${day}`;

/**
 * Tự xếp lịch: mỗi ngày một lần, khi mở web mà hôm nay không còn khối nào đang chờ.
 * Chỉ thay các khối do engine tự xếp và chưa khóa; khối do người dùng thêm hoặc đã khóa được giữ nguyên.
 * Tắt được ở Cài đặt (mục Giờ sinh hoạt).
 */
export function useAutoPlan(): void {
  const { prefs, today, weekStart, plan, restDays, replacePlan } = useData();
  const preview = usePlanPreview(weekStart);
  const toast = useToast();
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current || !prefs.auto_plan || restDays.has(today)) return;
    const nowMin = minutesOfDay(new Date());
    if (plan.some((b) => b.day === today && b.status === 'planned' && b.end_min > nowMin)) return;
    try {
      if (localStorage.getItem(key(today)) === '1') return;
      localStorage.setItem(key(today), '1');
    } catch {
      /* localStorage bị chặn: vẫn chỉ chạy một lần mỗi lần mở trang nhờ cờ trong bộ nhớ */
    }
    attempted.current = true;
    if (preview.result.blocks.length === 0) return;
    void replacePlan(preview.fromDay, preview.result.blocks).then((ok) => {
      if (ok) toast.info('Đã tự xếp lịch cho phần còn lại của tuần.');
    });
  }, [prefs.auto_plan, restDays, today, plan, preview, replacePlan, toast]);
}
