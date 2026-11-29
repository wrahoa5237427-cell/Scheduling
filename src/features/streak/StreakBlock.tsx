import { useState } from 'react';
import { useData } from '../../data/DataProvider';
import { STREAK_COPY } from '../../engine/scrollcopy';
import { formatStreak, nextMilestone, startStreak, streakView } from '../../engine/streak';
import { useNow } from '../../lib/useNow';
import { SlipDialog } from './SlipDialog';

/** Khối "Chuỗi không lướt" ở cột phải trang Hôm nay. Ẩn hoàn toàn nếu người dùng tắt trong Cài đặt. */
export function StreakBlock() {
  const { prefs, savePrefs } = useData();
  const now = useNow(60_000).getTime();
  const [slipOpen, setSlipOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const v = streakView(prefs, now);
  if (v.state === 'off') return null;
  const milestone = v.state === 'running' ? nextMilestone(v.seconds) : null;

  return (
    <div className="side-block">
      <div className="section-head">
        <h2>{STREAK_COPY.title}</h2>
      </div>
      {v.state === 'idle' ? (
        <>
          <p className="muted">{STREAK_COPY.rule}</p>
          <p className="hint">{STREAK_COPY.idle}</p>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await savePrefs(startStreak(Date.now()));
              setBusy(false);
            }}
          >
            Bắt đầu chuỗi
          </button>
        </>
      ) : (
        <>
          <p className="streak-num" aria-label={`Đã ${formatStreak(v.seconds)} không lướt`}>
            {formatStreak(v.seconds)}
          </p>
          <p className="muted">{STREAK_COPY.rule}</p>
          <p className="hint">
            Kỷ lục: {formatStreak(v.best)} · Tổng cộng: {formatStreak(v.total)}
            {milestone ? ` · ${STREAK_COPY.milestone(milestone.label, formatStreak(milestone.remaining))}` : ''}
          </p>
          <button type="button" className="btn btn-quiet" onClick={() => setSlipOpen(true)}>
            Mình đã lỡ lướt
          </button>
          <p className="hint">{STREAK_COPY.honest}</p>
        </>
      )}
      <SlipDialog open={slipOpen} onClose={() => setSlipOpen(false)} />
    </div>
  );
}
