import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Notice } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { alternativesFor, guessSource, leisureBudget, pausePrompt, urgeStats } from '../../engine/drift';
import { GATE_COPY, STREAK_COPY } from '../../engine/scrollcopy';
import { formatStreak, streakView } from '../../engine/streak';
import { addDays } from '../../lib/dates';
import { formatClock, formatMinutes } from '../../lib/format';
import type { UrgeOutcome } from '../../types';
import { useTimer } from '../focus/TimerProvider';
import { SlipDialog } from '../streak/SlipDialog';

/** Khóa có phiên bản. Lưu mốc giờ "đã chọn mở tiếp" để cổng không hiện lặp khi iOS chạy lại tự động hóa. */
const PASS_KEY = 'lichhoc:v2:gatepass';
type Step = 'pass' | 'wait' | 'choose' | 'alts' | 'timed' | 'done';

function readPass(): number {
  try {
    const v = JSON.parse(localStorage.getItem(PASS_KEY) ?? 'null') as { until?: unknown } | null;
    return v && typeof v.until === 'number' ? v.until : 0;
  } catch {
    return 0;
  }
}
function writePass(until: number): void {
  try {
    localStorage.setItem(PASS_KEY, JSON.stringify({ until }));
  } catch {
    /* localStorage bị chặn: bỏ qua */
  }
}
function clearPass(): void {
  try {
    localStorage.removeItem(PASS_KEY);
  } catch {
    /* bỏ qua */
  }
}

interface Result {
  kind: UrgeOutcome;
  text?: string;
  minutes?: number;
  until?: number;
}

/**
 * Khoan đã: dừng vài giây trước khi lướt. Web không chặn được ứng dụng khác, nên đây là một khoảng chờ ngắn
 * kèm câu hỏi "mở để làm gì" và lối thoát rõ ràng ở mọi bước. Không bao giờ khóa cứng, không bao giờ chấm điểm.
 * Có thể mở từ nút trong ứng dụng hoặc từ tự động hóa của điện thoại (xem trang Dọn môi trường).
 */
export function PausePage() {
  const { prefs, today, driftLogs, urges, addUrge, addDrift } = useData();
  const { timer } = useTimer();
  const [params] = useSearchParams();
  const app = (params.get('app') ?? '').trim().slice(0, 40);
  const fromShortcut = params.get('from') === 'shortcut';

  const [passUntil] = useState(() => (fromShortcut ? readPass() : 0));
  const [step, setStep] = useState<Step>(() => (passUntil > Date.now() ? 'pass' : 'wait'));
  const [left, setLeft] = useState(prefs.gate_wait_sec);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [slipOpen, setSlipOpen] = useState(false);
  const [admitted, setAdmitted] = useState(false);
  const [nowMin] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  useEffect(() => {
    const prev = document.title;
    document.title = 'Khoan đã';
    return () => {
      document.title = prev;
    };
  }, []);

  useEffect(() => {
    if (step !== 'wait') return;
    const id = window.setInterval(() => setLeft((v) => v - 1), 1000);
    return () => window.clearInterval(id);
  }, [step]);
  useEffect(() => {
    if (step === 'wait' && left <= 0) setStep('choose');
  }, [step, left]);

  const isTimed = step === 'done' && result?.kind === 'timed';
  useEffect(() => {
    if (!isTimed) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isTimed]);

  const urgesToday = urges.filter((u) => u.day === today).length;
  const prompt = pausePrompt(urgesToday);
  const alts = useMemo(() => alternativesFor(prefs, nowMin, urgesToday, 3), [prefs, nowMin, urgesToday]);
  const budget = leisureBudget(prefs.leisure_cap_min, today, driftLogs);
  const week = urgeStats(urges, addDays(today, -6), 7);
  const streak = streakView(prefs, now);

  async function record(kind: UrgeOutcome, extra: { text?: string; minutes?: number } = {}) {
    if (busy) return;
    setBusy(true);
    const d = new Date();
    const atMin = d.getHours() * 60 + d.getMinutes();
    const waited = step === 'wait' ? Math.max(0, prefs.gate_wait_sec - Math.max(0, left)) : prefs.gate_wait_sec;
    await addUrge({ day: today, at_min: atMin, src: app || 'khác', outcome: kind, wait_sec: waited });
    let until: number | undefined;
    if (kind === 'timed' && extra.minutes) {
      await addDrift({
        day: today, at_min: atMin, minutes: extra.minutes, source: guessSource(app), trigger: null, worth: null, planned: true, via: 'pause',
      });
      until = Date.now() + extra.minutes * 60_000;
      writePass(until);
    } else if (kind === 'needed' || kind === 'opened') {
      writePass(Date.now() + 5 * 60_000);
    }
    setResult({ kind, ...extra, until });
    setStep('done');
    setBusy(false);
  }

  const timerNotice = timer ? (
    <Notice
      title="Bạn đang trong một phiên học"
      actions={<Link to="/focus" className="btn btn-secondary btn-sm">Quay lại phiên học</Link>}
    >
      Chọn "Không mở nữa" nếu muốn học tiếp.
    </Notice>
  ) : null;

  return (
    <main className="gate" aria-labelledby="gate-title">
      <div className="gate-card">
        {step !== 'done' && timerNotice}

        {step === 'pass' && (
          <>
            <h1 id="gate-title">Bạn đang trong thời gian đã chọn</h1>
            <p>Còn khoảng {formatMinutes(Math.max(1, Math.ceil((passUntil - now) / 60_000)))}. Quay lại ứng dụng của bạn.</p>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                clearPass();
                setLeft(prefs.gate_wait_sec);
                setStep('wait');
              }}
            >
              Hỏi lại từ đầu
            </button>
          </>
        )}

        {step === 'wait' && (
          <>
            {app && <p className="gate-app">Bạn sắp mở {app}</p>}
            <div className="breath" role="timer" aria-label={`Chờ ${Math.max(0, left)} giây`}>
              <span className="breath-ring" aria-hidden="true" />
              <span className="breath-num">{Math.max(0, left)}</span>
            </div>
            <h1 id="gate-title">{prompt}</h1>
            {prefs.urge_plan !== '' && (
              <p className="cue-box">
                <b>Kế hoạch của bạn: </b>
                {prefs.urge_plan}
              </p>
            )}
            {streak.state === 'running' && <p className="muted">{STREAK_COPY.gate(formatStreak(streak.seconds))}</p>}
            <p className="gate-note">Hít vào khi vòng nở ra, thở ra khi vòng thu lại.</p>
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void record('stopped')}>
              Mình không muốn lướt nữa
            </button>
          </>
        )}

        {step === 'choose' && (
          <>
            <h1 id="gate-title">{prompt}</h1>
            <div className="gate-choices">
              <button type="button" className="outcome" disabled={busy} onClick={() => void record('stopped')}>
                <b>Không mở nữa</b>
                <span className="muted">Quay lại việc đang làm.</span>
              </button>
              <button type="button" className="outcome" disabled={busy} onClick={() => setStep('alts')}>
                <b>Làm một việc nhỏ khác</b>
                <span className="muted">Chọn một việc từ 2 đến 5 phút.</span>
              </button>
              <button type="button" className="outcome" disabled={busy} onClick={() => setStep('timed')}>
                <b>Mở có hẹn giờ</b>
                <span className="muted">Chọn 5, 10 hoặc 15 phút.</span>
              </button>
              <button type="button" className="outcome" disabled={busy} onClick={() => void record('needed')}>
                <b>Mình cần dùng thật</b>
                <span className="muted">Tra cứu, nhắn người thân, việc cần thiết.</span>
              </button>
              <button type="button" className="outcome" disabled={busy} onClick={() => void record('opened')}>
                <b>Vẫn mở, không hẹn giờ</b>
                <span className="muted">Web chỉ ghi lại một lần.</span>
              </button>
            </div>
            <p className="gate-note">{GATE_COPY.honest}</p>
          </>
        )}

        {step === 'alts' && (
          <>
            <h1 id="gate-title">Chọn một việc nhỏ</h1>
            <div className="gate-choices">
              {alts.map((a) => (
                <button key={a} type="button" className="outcome" disabled={busy} onClick={() => void record('alt', { text: a })}>
                  <b>{a}</b>
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-quiet" onClick={() => setStep('choose')}>Quay lại</button>
          </>
        )}

        {step === 'timed' && (
          <>
            <h1 id="gate-title">Hẹn bao nhiêu phút?</h1>
            {budget.state !== 'off' && (
              <p className="muted">
                {budget.remaining > 0 ? `Quỹ lướt hôm nay còn ${formatMinutes(budget.remaining)}.` : 'Hôm nay bạn đã hết quỹ lướt. Vẫn hẹn được, web chỉ ghi lại.'}
              </p>
            )}
            <div className="gate-mins">
              {[5, 10, 15].map((m) => (
                <button key={m} type="button" className="btn btn-secondary btn-lg" disabled={busy} onClick={() => void record('timed', { minutes: m })}>
                  {m} phút
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-quiet" onClick={() => setStep('choose')}>Quay lại</button>
          </>
        )}

        {step === 'done' && result && (
          <div className="gate-done">
            {timerNotice}
            {result.kind === 'alt' ? (
              <>
                <h1 id="gate-title">{result.text}</h1>
                <p>{GATE_COPY.alt}</p>
              </>
            ) : result.kind === 'timed' && result.minutes ? (
              <>
                <h1 id="gate-title">Đã hẹn {result.minutes} phút</h1>
                <p className="gate-clock" role="timer" aria-label="Thời gian còn lại">
                  {formatClock(Math.max(0, Math.round(((result.until ?? now) - now) / 1000)))}
                </p>
                <p>{GATE_COPY.timed(result.minutes)}</p>
              </>
            ) : (
              <>
                <h1 id="gate-title">{result.kind === 'stopped' ? 'Đã ghi một lần dừng lại' : result.kind === 'needed' ? 'Đã ghi' : 'Đã ghi một lần mở'}</h1>
                <p>{result.kind === 'stopped' ? GATE_COPY.stopped : result.kind === 'needed' ? GATE_COPY.needed : GATE_COPY.opened}</p>
              </>
            )}
            {streak.state === 'running' && (result.kind === 'stopped' || result.kind === 'alt') && (
              <p className="muted">{STREAK_COPY.gate(formatStreak(streak.seconds))}</p>
            )}
            {streak.state === 'running' && !admitted && (result.kind === 'timed' || result.kind === 'opened') && (
              <div className="stack-sm">
                <p className="muted">{STREAK_COPY.gateAdmit}</p>
                <button type="button" className="btn btn-secondary" onClick={() => setSlipOpen(true)}>Mình đã lỡ lướt</button>
              </div>
            )}
            {week.considered >= 2 && (
              <p className="muted">Tuần này bạn dừng lại hoặc đổi sang việc khác {week.resisted} trên {week.considered} lần.</p>
            )}
            <div className="cluster">
              {result.kind === 'stopped' || result.kind === 'alt' ? (
                <Link to="/focus" className="btn btn-primary">{timer ? 'Về phiên học' : 'Bắt đầu Focus'}</Link>
              ) : (
                <Link to="/" className="btn btn-primary">Về Hôm nay</Link>
              )}
              {(result.kind === 'stopped' || result.kind === 'alt') && <Link to="/" className="btn btn-quiet">Về Hôm nay</Link>}
            </div>
          </div>
        )}
      </div>
      <SlipDialog open={slipOpen} onClose={() => setSlipOpen(false)} onDone={() => setAdmitted(true)} />
    </main>
  );
}
