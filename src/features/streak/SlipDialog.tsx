import { useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { STREAK_COPY } from '../../engine/scrollcopy';
import { formatStreak, resetStreak, streakView } from '../../engine/streak';

const MINUTES = [5, 10, 20, 30, 60];

/**
 * Thừa nhận một lần lỡ lướt: chuỗi về 0 và bắt đầu lại ngay. Kỷ lục và tổng thời gian không lướt được giữ lại.
 * Có thể kèm số phút (không bắt buộc) để lần lỡ này vào số liệu tuần. Giọng điệu trung tính, không phán xét.
 */
export function SlipDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone?: () => void }) {
  const { prefs, savePrefs, addDrift, today } = useData();
  const toast = useToast();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const v = streakView(prefs, Date.now());

  async function confirm() {
    if (busy) return;
    setBusy(true);
    const nowMs = Date.now();
    const patch = resetStreak(prefs, nowMs);
    const ok = await savePrefs(patch);
    if (ok && minutes) {
      const d = new Date(nowMs);
      await addDrift({
        day: today,
        at_min: Math.min(1439, Math.max(0, d.getHours() * 60 + d.getMinutes() - minutes)),
        minutes,
        source: 'feed',
        trigger: null,
        worth: null,
        planned: false,
        via: 'manual',
      });
    }
    setBusy(false);
    if (ok) {
      setMinutes(null);
      toast.info(STREAK_COPY.after(formatStreak(patch.streak_total_sec)));
      onDone?.();
      onClose();
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={STREAK_COPY.slipTitle}>
      <div className="stack">
        <p>{STREAK_COPY.slipBody(formatStreak(v.seconds), formatStreak(v.best))}</p>
        <div className="field">
          <span className="label" id="slip-ask">{STREAK_COPY.slipAsk}</span>
          <div className="presets" role="group" aria-labelledby="slip-ask">
            {MINUTES.map((m) => (
              <button key={m} type="button" className="choice" aria-pressed={minutes === m} onClick={() => setMinutes(minutes === m ? null : m)}>
                {m} phút
              </button>
            ))}
          </div>
        </div>
        <div className="cluster">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void confirm()}>
            {busy ? 'Đang lưu…' : 'Đặt lại chuỗi về 0'}
          </button>
          <button type="button" className="btn btn-quiet" onClick={onClose}>Để sau</button>
        </div>
      </div>
    </Dialog>
  );
}
