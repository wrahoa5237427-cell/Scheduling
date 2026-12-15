import { useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { decideAutoPlan, planSignature } from '../../engine/autoplan';
import { settleCovered } from '../../engine/missed';
import { minutesOfDay } from '../../engine/time';
import { effectiveTargets } from '../../lib/stats';
import { useNow } from '../../lib/useNow';
import { useTimer } from '../focus/TimerProvider';
import { usePlanPreview } from '../week/usePlanPreview';

const SIG_KEY = 'lichhoc:plansig';
const COOLDOWN_MS = 30_000; // sau một lần lưu lỗi, chờ chừng này rồi mới thử lại
const SAME_STAMP_MS = 60_000; // cùng một tình huống thì không xếp lại quá một lần mỗi phút (chặn vòng lặp)

/**
 * Lịch luôn theo kịp thực tế. Web tự xếp lại phần còn lại của tuần khi:
 *  - bạn thêm, sửa, xóa việc hoặc đổi hạn và độ ưu tiên; đổi mục tiêu tuần, lĩnh vực, lịch cố định, ngày nghỉ, giờ sinh hoạt;
 *  - sang ngày mới (phần chưa kịp làm hôm qua được dồn sang các khung giờ còn lại, việc ưu tiên cao xếp trước);
 *  - có khối đã qua giờ mà chưa làm: phần đó được xếp bù vào khung còn lại.
 * Chỉ thay các khối do engine tự xếp và chưa khóa. Khối bạn thêm hoặc đã sửa được giữ nguyên.
 * Chạy ở mọi trang (gắn trong Layout), nên thêm việc ở trang Việc cũng làm lịch cập nhật.
 * Tắt được ở Cài đặt, mục Giờ sinh hoạt.
 */
export function useAutoPlan(): void {
  const { prefs, today, weekStart, plan, entries, restDays, replacePlan, tasks, goals, areas, fixedBlocks, synced, userId } = useData();
  const { timer } = useTimer();
  const runningId = timer?.plan_block_id ?? null;
  const preview = usePlanPreview(weekStart);
  const toast = useToast();
  const nowMin = minutesOfDay(useNow(60_000));
  const busy = useRef(false);
  const failedAt = useRef(0);
  const lastTry = useRef<{ stamp: string; at: number } | null>(null);
  const [retry, setRetry] = useState(0);
  const storeKey = `${SIG_KEY}:${userId}`;
  // Khối đã được học phủ đủ không phải khối bỏ sót.
  const settledPlan = useMemo(() => settleCovered(plan, entries, today).plan, [plan, entries, today]);

  // Dấu vân tay của mọi thứ làm thay đổi kết quả xếp lịch (trừ chính các khối đã xếp, để không tự gọi nhau mãi).
  const sig = useMemo(
    () => planSignature({ today, tasks, targets: effectiveTargets(goals, weekStart), areas, fixed: fixedBlocks, restDays, prefs }),
    [today, tasks, goals, areas, fixedBlocks, restDays, prefs, weekStart],
  );

  useEffect(() => {
    // Chưa tải xong dữ liệu thật thì chưa xếp: bản chụp cũ có thể làm ghi đè lịch mới hơn trên máy chủ.
    if (!prefs.auto_plan || !synced) return;
    const timer900 = window.setTimeout(() => {
      if (busy.current || Date.now() - failedAt.current < COOLDOWN_MS) return;
      let last: string | null = null;
      try {
        last = localStorage.getItem(storeKey);
      } catch {
        /* localStorage bị chặn: coi như chưa từng xếp */
      }
      const d = decideAutoPlan({ sig, last, plan: settledPlan, today, weekStart, nowMin, runningId });
      if (!d.run) return;
      const remember = (): void => {
        try {
          localStorage.setItem(storeKey, d.stamp);
        } catch {
          /* bỏ qua */
        }
      };
      const blocks = preview.result.blocks;
      if (blocks.length === 0) {
        remember(); // không có gì để xếp: không xóa lịch cũ, và không thử lại cho tới khi dữ liệu đổi
        return;
      }
      const now = Date.now();
      if (lastTry.current && lastTry.current.stamp === d.stamp && now - lastTry.current.at < SAME_STAMP_MS) return;
      lastTry.current = { stamp: d.stamp, at: now };
      busy.current = true;
      void replacePlan(preview.fromDay, blocks)
        .then((ok) => {
          if (ok) {
            remember();
            toast.info(d.reason === 'missed' ? 'Đã xếp phần chưa kịp làm sang các khung giờ còn lại.' : 'Đã cập nhật lịch cho khớp với thay đổi của bạn.');
          } else {
            failedAt.current = Date.now();
            window.setTimeout(() => setRetry((n) => n + 1), COOLDOWN_MS + 500); // hết thời gian chờ thì thử lại
          }
        })
        .finally(() => {
          busy.current = false;
        });
    }, 900); // gom nhiều thay đổi liên tiếp thành một lần xếp
    return () => window.clearTimeout(timer900);
  }, [prefs.auto_plan, synced, sig, settledPlan, today, weekStart, nowMin, runningId, preview, replacePlan, toast, storeKey, retry]);
}
