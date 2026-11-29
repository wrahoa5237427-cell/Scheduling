import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { IconBreath, IconNote, IconPause, IconPlay, IconReturn, IconStop } from '../../components/icons';
import { Notice } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { suggestForBlock } from '../../engine/assign';
import { alternativesFor } from '../../engine/drift';
import { PHONE_LABEL } from '../../engine/scrollcopy';
import { fmtMin, spanText } from '../../engine/time';
import { breakFor } from '../../engine/windows';
import { areaMap, colorVars } from '../../lib/areas';
import { addDays, parseISODate } from '../../lib/dates';
import { formatClock, formatDuration, formatMinutes } from '../../lib/format';
import { effectiveTargets, sumByArea } from '../../lib/stats';
import { PHONE_STATES, elapsedSeconds, remainingSeconds } from '../../lib/timer';
import type { Outcome, PhoneState, TimeEntry } from '../../types';
import { useTimer } from './TimerProvider';
import type { CSSProperties } from 'react';

const PRESETS = [
  { min: 5, label: '5 phút, chỉ để khởi động' },
  { min: 15, label: '15 phút' },
  { min: 25, label: '25 phút' },
  { min: 40, label: '40 phút' },
  { min: 50, label: '50 phút' },
];

const TIPS = [
  'Tự kiểm tra thay vì đọc lại: che đáp án, thử nhớ lại, rồi mới so với bài.',
  'Trộn các dạng bài trong một buổi thay vì làm hết dạng này rồi mới sang dạng khác.',
  'Chia nhỏ qua nhiều ngày hiệu quả hơn dồn vào một buổi.',
];

const OUTCOMES: { value: Outcome; title: string; hint: string }[] = [
  { value: 'done', title: 'Xong', hint: 'Mình làm được phần định làm.' },
  { value: 'partial', title: 'Một phần', hint: 'Làm được một phần, còn dở.' },
  { value: 'wandering', title: 'Lan man', hint: 'Thời gian trôi đi mà ít việc xong.' },
];

export function FocusPage() {
  const { timer } = useTimer();
  const [saved, setSaved] = useState<TimeEntry | null>(null);
  if (timer) return <RunningView onSaved={setSaved} />;
  if (saved) return <AfterSession entry={saved} onDone={() => setSaved(null)} />;
  return <SetupView />;
}

function SetupView() {
  const { areas, allAreas, tasks, plan, prefs, entries, today, goals, weekStart, dayStates } = useData();
  const { start } = useTimer();
  const [params] = useSearchParams();
  const block = plan.find((b) => b.id === params.get('block')) ?? null;
  const paramTask = tasks.find((t) => t.id === params.get('task')) ?? null;
  const [areaId, setAreaId] = useState(() => block?.area_id ?? paramTask?.area_id ?? params.get('area') ?? entries[0]?.area_id ?? areas[0]?.id ?? '');
  const [taskId, setTaskId] = useState(() => {
    if (paramTask) return paramTask.id;
    if (!block) return '';
    const energy = dayStates.find((d) => d.day === today)?.energy ?? null;
    return suggestForBlock({ minutes: block.end_min - block.start_min, areaId: block.area_id, tasks, today, energy, limit: 1 })[0]?.id ?? '';
  });
  const [minutes, setMinutes] = useState(() => (block ? Math.min(120, block.end_min - block.start_min) : prefs.focus_min));
  // Nhớ lựa chọn gần nhất để bắt đầu nhanh; người dùng vẫn đổi được mỗi phiên.
  const lastPhone = useMemo(() => entries.find((e) => e.phone_state), [entries]);
  const [phone, setPhone] = useState<PhoneState | null>(() => lastPhone?.phone_state ?? null);
  const [dnd, setDnd] = useState(() => lastPhone?.phone_dnd ?? false);
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const effectiveArea = areaById.has(areaId) ? areaId : (areas[0]?.id ?? '');
  const task = tasks.find((t) => t.id === taskId) ?? null;
  const taskOptions = tasks.filter((t) => t.status === 'TODO' && t.area_id === effectiveArea);
  const lastStep = useMemo(() => [...entries].sort((a, b) => (a.ended_at < b.ended_at ? 1 : -1)).find((e) => e.next_step)?.next_step ?? null, [entries]);
  const limit = useMemo(() => {
    const a = areaById.get(effectiveArea);
    if (!a || a.kind !== 'limit') return null;
    const cap = effectiveTargets(goals, weekStart)[a.id] ?? 0;
    if (cap <= 0) return null;
    const sec = sumByArea(entries, parseISODate(weekStart), parseISODate(addDays(weekStart, 7)))[a.id] ?? 0;
    const used = Math.round(sec / 60);
    return { over: used >= cap, used, cap };
  }, [areaById, effectiveArea, goals, weekStart, entries]);
  const cue = lastStep ?? (prefs.start_cue || null);
  const tip = TIPS[Number(today.slice(-2)) % TIPS.length];

  if (areas.length === 0) {
    return (
      <div className="page page-narrow">
        <EmptyState title="Chưa có lĩnh vực nào" action={<Link to="/setup" className="btn btn-primary">Thiết lập lĩnh vực</Link>}>
          Cần có ít nhất một lĩnh vực (ví dụ Toán, Tiếng Anh) để bắt đầu một phiên học.
        </EmptyState>
      </div>
    );
  }

  function onStart(e: FormEvent) {
    e.preventDefault();
    start({
      area_id: effectiveArea,
      project_id: task?.project_id ?? null,
      task_id: task?.id ?? null,
      plan_block_id: block?.id ?? null,
      title: task?.title ?? block?.title ?? null,
      cue,
      plannedSeconds: Math.max(1, minutes) * 60,
      phone_state: phone,
      phone_dnd: dnd,
    });
  }

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <div>
          <h1>Focus</h1>
          <p className="page-sub">
            {block ? `Khối học ${fmtMin(block.start_min)} đến ${fmtMin(block.end_min)}.` : 'Chọn việc và thời lượng, rồi bắt đầu.'}
          </p>
        </div>
      </header>
      <form className="form setup-form" onSubmit={onStart}>
        {cue && (
          <p className="cue-box">
            <b>{lastStep ? 'Bước đầu tiên bạn đã ghi: ' : 'Tín hiệu bắt đầu của bạn: '}</b>
            {cue}
          </p>
        )}
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="f-area">Lĩnh vực</label>
            <select id="f-area" className="select" value={effectiveArea} disabled={block !== null} onChange={(e) => { setAreaId(e.target.value); setTaskId(''); }}>
              {allAreas.filter((a) => !a.archived || a.id === effectiveArea).map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="f-task">Việc (không bắt buộc)</label>
            <select id="f-task" className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
              <option value="">Không chọn việc cụ thể</option>
              {taskOptions.map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <span className="label">Thời lượng</span>
          <div className="presets">
            {PRESETS.map((p) => (
              <button key={p.min} type="button" className="choice" aria-pressed={minutes === p.min} onClick={() => setMinutes(p.min)}>
                {p.label}
              </button>
            ))}
          </div>
          {!PRESETS.some((p) => p.min === minutes) && <span className="hint">Thời lượng theo khối học: {minutes} phút.</span>}
          <span className="hint">Khó bắt đầu? Chọn 5 phút. Hết 5 phút bạn có thể dừng hoặc thêm giờ.</span>
        </div>
        <div className="field">
          <span className="label" id="f-phone">Điện thoại lúc học</span>
          <div className="presets" role="group" aria-labelledby="f-phone">
            {PHONE_STATES.map((st) => (
              <button key={st} type="button" className="choice" aria-pressed={phone === st} onClick={() => setPhone(phone === st ? null : st)}>
                {PHONE_LABEL[st]}
              </button>
            ))}
          </div>
          <label className="check-line">
            <input type="checkbox" className="check" checked={dnd} onChange={(e) => setDnd(e.target.checked)} />
            <span>Đã bật Không làm phiền</span>
          </label>
          <span className="hint">Không có cách nào đúng cho mọi người. Ghi lại để web so sánh các phiên của chính bạn khi đủ dữ liệu.</span>
        </div>
        {limit?.over && (
          <Notice tone="plain">
            Lĩnh vực này đã dùng {formatMinutes(limit.used)} trên giới hạn {formatMinutes(limit.cap)} của tuần. Bạn vẫn có thể học, hoặc chuyển sang việc khác. Đây chỉ là nhắc nhẹ.
          </Notice>
        )}
        <div>
          <button type="submit" className="btn btn-primary btn-lg">
            <IconPlay size={20} />
            Bắt đầu {minutes} phút
          </button>
        </div>
        <p className="tip">{tip}</p>
      </form>
    </div>
  );
}

function RunningView({ onSaved }: { onSaved: (e: TimeEntry) => void }) {
  const { allAreas, addThought, prefs } = useData();
  const { timer, nowMs, lastLeaveSec, stale, dismissStale, pause, resume, distract, extend, discard, dismissLeave, finish } = useTimer();
  const [ending, setEnding] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [nextStep, setNextStep] = useState('');
  const [thought, setThought] = useState('');
  const [thoughtSaved, setThoughtSaved] = useState(false);
  const [showCue, setShowCue] = useState(false);
  const [busy, setBusy] = useState(false);

  // Trong lúc học, ẩn thanh điều hướng để ít thứ kéo mắt ra ngoài việc đang làm.
  useEffect(() => {
    document.body.dataset.focusMode = '1';
    return () => {
      delete document.body.dataset.focusMode;
    };
  }, []);

  useEffect(() => {
    if (!showCue) return;
    const id = window.setTimeout(() => setShowCue(false), 12_000);
    return () => window.clearTimeout(id);
  }, [showCue]);

  if (!timer) return null;
  const area = allAreas.find((a) => a.id === timer.area_id);
  const running = timer.runningSince !== null;
  const rem = remainingSeconds(timer, nowMs);
  const over = rem < 0;
  const elapsed = elapsedSeconds(timer, nowMs);
  const pct = Math.min(100, (elapsed / timer.plannedSeconds) * 100);
  const title = timer.title ?? area?.name ?? 'Phiên học';

  async function onSave() {
    if (busy) return;
    setBusy(true);
    const entry = await finish({ outcome, next_step: nextStep });
    setBusy(false);
    if (entry) onSaved(entry);
  }
  async function onThought(e: FormEvent) {
    e.preventDefault();
    if (await addThought(thought)) {
      setThought('');
      setThoughtSaved(true);
      window.setTimeout(() => setThoughtSaved(false), 3000);
    }
  }
  function onDiscard() {
    if (window.confirm('Bỏ phiên này? Thời gian đã chạy sẽ không được lưu.')) discard();
  }

  return (
    <div className="page page-narrow">
      <div className="focus-stage">
        <div className="focus-what">
          <h1>{title}</h1>
          <span className="pill" style={area ? (colorVars(area.color) as CSSProperties) : undefined}>{area?.name ?? 'Không rõ'}</span>
        </div>

        <div className={over ? 'clock is-over' : running ? 'clock' : 'clock is-paused'} role="timer" aria-live="off" aria-label={over ? `Quá giờ dự định ${formatClock(-rem)}` : `Còn ${formatClock(rem)}`}>
          {over ? '+' : ''}{formatClock(Math.abs(rem))}
        </div>
        <div className="focus-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
        <p className="muted">
          {running ? (over ? 'Đã quá giờ dự định.' : `Dự định ${spanText(Math.round(timer.plannedSeconds / 60))}`) : 'Đang tạm dừng'}
        </p>

        {stale && (
          <Notice tone="warn" title="Phiên này đã chạy quá lâu" actions={<button type="button" className="btn btn-secondary btn-sm" onClick={dismissStale}>Đã hiểu</button>}>
            Phiên đã vượt xa thời lượng dự định nên được tạm dừng ở mốc dự định cộng 10 phút, để thời gian bị bỏ quên không tính là giờ học. Hãy kiểm tra rồi kết thúc.
          </Notice>
        )}
        {over && !ending && (
          <Notice tone="plain" title="Hết thời gian dự định">
            Bạn có thể kết thúc ở đây, hoặc thêm 10 phút nếu đang vào guồng.
          </Notice>
        )}
        {showCue && (
          <p className="cue-box" role="status">
            <b>Quay lại: </b>
            {timer.cue ?? 'bước bạn đang làm dở'}
          </p>
        )}
        {lastLeaveSec !== null && <AwayPrompt sec={lastLeaveSec} onDone={dismissLeave} />}

        {!ending && (
          <>
            <div className="focus-actions">
              {running ? (
                <button type="button" className="btn btn-primary btn-lg" onClick={pause}><IconPause size={20} />Tạm dừng</button>
              ) : (
                <button type="button" className="btn btn-primary btn-lg" onClick={resume}><IconPlay size={20} />Tiếp tục</button>
              )}
              <button type="button" className="btn btn-secondary btn-lg" onClick={() => { distract(); setShowCue(true); }}>
                <IconReturn size={20} />
                Mình vừa lạc
              </button>
              {over && (
                <button type="button" className="btn btn-secondary btn-lg" onClick={() => extend(600)}>Thêm 10 phút</button>
              )}
              <button type="button" className="btn btn-quiet btn-lg" onClick={() => setEnding(true)}><IconStop size={20} />Kết thúc</button>
            </div>
            <p className="focus-counts num">
              <span>Số lần lạc: {timer.distractions}</span>
              {prefs.track_tab_leaves && <span>Số lần rời tab: {timer.tabLeaves}</span>}
            </p>
            <form className="focus-note quick-add-row" onSubmit={onThought}>
              <label className="sr-only" htmlFor="focus-thought">Ghi nhanh một ý nghĩ</label>
              <input id="focus-thought" className="input" value={thought} maxLength={500} placeholder="Có ý gì chen vào? Ghi nhanh rồi quay lại" onChange={(e) => setThought(e.target.value)} />
              <button type="submit" className="btn btn-secondary" disabled={thought.trim() === ''}><IconNote size={18} />Ghi</button>
            </form>
            {thoughtSaved && <p className="muted" role="status">Đã ghi vào thùng ý nghĩ. Quay lại việc đang làm.</p>}
            <Link to="/" className="btn btn-quiet btn-sm">Rời trang này, timer vẫn chạy</Link>
          </>
        )}

        {ending && (
          <section className="stack-sm focus-note" aria-label="Kết thúc phiên">
            <h2>Phiên này thế nào?</h2>
            <div className="outcomes" role="radiogroup" aria-label="Kết quả phiên">
              {OUTCOMES.map((o) => (
                <button key={o.value} type="button" role="radio" aria-checked={outcome === o.value} className="outcome" onClick={() => setOutcome(o.value)}>
                  <b>{o.title}</b>
                  <span>{o.hint}</span>
                </button>
              ))}
            </div>
            <div className="field">
              <label className="label" htmlFor="next-step">Mai bắt đầu từ đâu?</label>
              <textarea id="next-step" className="textarea" value={nextStep} maxLength={200} placeholder="Ví dụ: Làm tiếp bài 3 trang 12" onChange={(e) => setNextStep(e.target.value)} />
              <span className="hint">Ghi một bước nhỏ. Lần sau web sẽ nhắc lại đúng chỗ này.</span>
            </div>
            <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="btn btn-primary" onClick={() => void onSave()} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu phiên'}</button>
              <button type="button" className="btn btn-quiet" onClick={() => setEnding(false)}>Quay lại học</button>
              <button type="button" className="btn btn-quiet" onClick={onDiscard}>Bỏ phiên này</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Vừa quay lại tab: một chạm để ghi nếu đó là lướt, hoặc đóng nếu không. Không tính điểm, không hỏi thêm. */
function AwayPrompt({ sec, onDone }: { sec: number; onDone: () => void }) {
  const { addDrift, today } = useData();
  async function scrolled() {
    const d = new Date();
    const m = Math.max(1, Math.ceil(sec / 60));
    await addDrift({
      day: today, at_min: Math.max(0, d.getHours() * 60 + d.getMinutes() - m), minutes: m, source: 'feed', trigger: null, worth: null, planned: false, via: 'focus',
    });
    onDone();
  }
  return (
    <Notice
      tone="plain"
      title={`Bạn vừa rời tab khoảng ${formatDuration(sec)}`}
      actions={
        <>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void scrolled()}>
            Mình vừa lướt
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={onDone}>
            Không, đã hiểu
          </button>
        </>
      }
    >
      Nếu vừa lướt, ghi lại để thấy mẫu hình. Không ai chấm điểm. Rồi quay lại việc đang làm.
    </Notice>
  );
}

function AfterSession({ entry, onDone }: { entry: TimeEntry; onDone: () => void }) {
  const breakMin = breakFor(Math.round(entry.duration_seconds / 60));
  const [left, setLeft] = useState<number | null>(null);
  const { prefs } = useData();
  const [nowMin] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  const alt = useMemo(() => alternativesFor(prefs, nowMin, Math.round(entry.duration_seconds / 60), 1)[0] ?? null, [prefs, nowMin, entry.duration_seconds]);

  useEffect(() => {
    if (left === null || left <= 0) return;
    const id = window.setTimeout(() => setLeft((v) => (v === null ? v : v - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [left]);

  return (
    <div className="page page-narrow">
      <div className="focus-stage">
        <h1>Đã lưu phiên học</h1>
        <p className="muted">
          Bạn đã học {formatDuration(entry.duration_seconds)}.
          {entry.next_step ? ' Bước đầu tiên cho lần sau đã được ghi lại.' : ''}
          {(entry.away_seconds ?? 0) >= 30 ? ` Rời tab tổng cộng ${formatDuration(entry.away_seconds)}.` : ''}
        </p>
        {left === null ? (
          <div className="stack-sm" style={{ justifyItems: 'center' }}>
            <p>Nghỉ {breakMin} phút trước khi làm tiếp. Đứng dậy, uống nước, nhìn ra xa.</p>
            <button type="button" className="btn btn-secondary" onClick={() => setLeft(breakMin * 60)}>Bắt đầu nghỉ {breakMin} phút</button>
            {alt && <p className="muted">Giờ nghỉ là lúc dễ cầm điện thoại nhất. Thử: {alt}</p>}
            <Link to="/pause?from=break" className="btn btn-quiet btn-sm">
              <IconBreath size={16} />
              Mình đang muốn lướt
            </Link>
          </div>
        ) : left > 0 ? (
          <div className="clock" role="timer" aria-live="off">{formatClock(left)}</div>
        ) : (
          <Notice tone="ok" title="Hết giờ nghỉ">Sẵn sàng thì bắt đầu phiên tiếp theo.</Notice>
        )}
        <div className="focus-actions">
          <Link to="/focus" className="btn btn-primary" onClick={onDone}>Học tiếp</Link>
          <Link to="/" className="btn btn-quiet" onClick={onDone}>Về trang Hôm nay</Link>
        </div>
      </div>
    </div>
  );
}
