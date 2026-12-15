import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconPhone } from '../../components/icons';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { addDays } from '../../lib/dates';
import { assessTier, evaluateProgram, median, optionalTasks, recentMinutes, requiredTasks, supportEmphasis, taskDoneOn, weekStrip } from '../../engine/detox';
import {
  LEVEL_BLURB, LEVEL_NAME, LEVELS, SELF_ANSWERS, SELF_QUESTIONS, TIERS, tasksOfLevel,
} from '../../engine/detoxCatalog';
import type { DetoxLevel, DetoxProgram, DetoxTier } from '../../types';
import { AboutBox, SupportBox } from './DetoxInfo';
import { LevelStepper } from './LevelStepper';
import { TaskCard } from './TaskCard';
import { useDetox } from './useDetox';

type Dx = ReturnType<typeof useDetox>;

const dm = (day: string): string => `${day.slice(8)}/${day.slice(5, 7)}`;

// ---------------------------------------------------------------- bắt đầu

function Onboarding({ dx }: { dx: Dx }) {
  const { driftDays, today } = useData();
  const toast = useToast();
  const [answers, setAnswers] = useState<(number | null)[]>(() => SELF_QUESTIONS.map(() => null));
  const [override, setOverride] = useState<DetoxTier | null>(null);
  const [busy, setBusy] = useState(false);
  const mins = useMemo(() => recentMinutes(driftDays, today), [driftDays, today]);
  const complete = answers.every((a) => a !== null);
  const assessment = useMemo(
    () => assessTier({ drift: driftDays, today, answers: complete ? (answers as number[]) : null }),
    [driftDays, today, answers, complete],
  );
  const tier = override ?? assessment?.tier ?? null;

  async function begin() {
    if (!tier || busy) return;
    setBusy(true);
    const ok = await dx.start(tier, assessment?.baselineMin ?? null);
    setBusy(false);
    if (ok) toast.info('Đã bắt đầu. Làm từng việc nhỏ ở cấp 1 là đủ.');
  }

  return (
    <section className="section dtx-card" aria-labelledby="dtx-start">
      <div className="section-head"><h2 id="dtx-start">Bắt đầu</h2></div>
      <p className="muted">
        Chương trình có 4 cấp, đi từ việc dễ nhất. Bạn luôn giữ Zalo, Messenger và YouTube xem video dài. Chỉ khi một cấp ổn, bạn mới sang cấp tiếp, và bạn tự quyết định việc đó.
      </p>
      <p className="hint">Nếu bạn dưới 16 tuổi, hãy nói với bố mẹ hoặc một người lớn bạn tin trước khi bắt đầu.</p>

      <h3>Số liệu của bạn</h3>
      {mins.length >= 5 ? (
        <p>Trong {mins.length} ngày có số liệu gần đây, số phút điện thoại trung vị của bạn là khoảng <b>{Math.round(median(mins) ?? 0)} phút mỗi ngày</b>. Mức này dùng làm điểm xuất phát để so sánh sau này.</p>
      ) : (
        <p className="hint">
          Chưa đủ số liệu (cần số phút của ít nhất 5 trong 14 ngày gần nhất, hiện có {mins.length}). Bạn nhập số phút ở trang Hôm nay hoặc ngay sau khi bắt đầu. Trong lúc đó, 5 câu dưới đây giúp chọn mức.
        </p>
      )}

      <h3>5 câu tự đánh giá</h3>
      <p className="hint">Đây là câu hỏi định hướng để chọn điểm xuất phát, không phải thang chẩn đoán. Chọn câu đúng nhất với 2 tuần gần đây.</p>
      <div className="dtx-questions">
        {SELF_QUESTIONS.map((q, i) => (
          <fieldset key={q} className="dtx-q">
            <legend>{q}</legend>
            <div className="choice-grid">
              {SELF_ANSWERS.map((label, v) => (
                <button
                  key={label}
                  type="button"
                  className="choice"
                  aria-pressed={answers[i] === v}
                  onClick={() => setAnswers((prev) => prev.map((x, k) => (k === i ? v : x)))}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <h3>Mức hỗ trợ gợi ý</h3>
      {tier ? (
        <>
          <p>
            <b>{TIERS[tier].label}.</b> {TIERS[tier].blurb}
          </p>
          <p className="hint">
            {assessment?.basis === 'both' && 'Dựa trên cả số phút và câu trả lời, lấy mức cao hơn của hai tín hiệu. '}
            {assessment?.basis === 'data' && 'Dựa trên số phút điện thoại của bạn. '}
            {assessment?.basis === 'self' && 'Dựa trên câu trả lời của bạn. '}
            Chọn mức cao hơn thì chương trình đi chậm hơn và có nhiều hỗ trợ hơn. Bạn đổi được bất cứ lúc nào.
          </p>
          <div className="choice-grid" role="group" aria-label="Chọn mức hỗ trợ">
            {(['light', 'moderate', 'heavy'] as DetoxTier[]).map((t) => (
              <button key={t} type="button" className="choice" aria-pressed={tier === t} onClick={() => setOverride(t)}>
                {TIERS[t].label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="hint">Trả lời đủ 5 câu (hoặc nhập thêm số phút các ngày qua) để web gợi ý mức.</p>
      )}

      <div>
        <button type="button" className="btn" disabled={!tier || busy} onClick={() => void begin()}>
          Bắt đầu ở cấp 1
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- đang chạy

function CheckIn({ dx }: { dx: Dx }) {
  const { driftDays, today, saveDriftDay } = useData();
  const toast = useToast();
  const yesterday = addDays(today, -1);
  const [which, setWhich] = useState<'yesterday' | 'today'>('yesterday');
  const day = which === 'yesterday' ? yesterday : today;
  const existing = driftDays.find((d) => d.day === day) ?? null;
  const [text, setText] = useState('');
  const craving = dx.days.find((d) => d.day === today)?.craving ?? null;

  async function saveMinutes() {
    const m = Number(text);
    if (text.trim() === '' || !Number.isFinite(m) || m < 0 || m > 1440) {
      toast.error('Số phút phải từ 0 đến 1440.');
      return;
    }
    const ok = await saveDriftDay(day, m, existing?.pickups ?? null);
    if (ok) {
      setText('');
      toast.info(`Đã lưu ${Math.round(m)} phút cho ngày ${dm(day)}.`);
    }
  }

  return (
    <section className="section dtx-card" aria-labelledby="dtx-checkin">
      <div className="section-head"><h2 id="dtx-checkin">Check-in hôm nay</h2></div>
      <div className="field">
        <span className="label">Hôm nay muốn mở điện thoại để lướt mạnh đến mức nào?</span>
        <div className="choice-grid" role="group" aria-label="Mức thèm lướt từ 1 đến 5">
          {[1, 2, 3, 4, 5].map((v) => (
            <button key={v} type="button" className="choice" aria-pressed={craving === v} onClick={() => void dx.setCraving(craving === v ? null : v)}>
              {v}
            </button>
          ))}
        </div>
        <span className="hint">1 là gần như không, 5 là rất mạnh. Chỉ để bạn tự quan sát.</span>
      </div>
      <div className="field">
        <span className="label">Số phút dùng điện thoại</span>
        <div className="choice-grid" role="group" aria-label="Chọn ngày">
          <button type="button" className="choice" aria-pressed={which === 'yesterday'} onClick={() => setWhich('yesterday')}>Hôm qua ({dm(yesterday)})</button>
          <button type="button" className="choice" aria-pressed={which === 'today'} onClick={() => setWhich('today')}>Hôm nay</button>
        </div>
        <div className="input-unit">
          <input
            className="input input-sm"
            type="number"
            inputMode="numeric"
            min={0}
            max={1440}
            placeholder={existing ? String(existing.minutes) : 'phút'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={`Số phút dùng điện thoại ngày ${dm(day)}`}
          />
          <span>phút</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void saveMinutes()}>Lưu</button>
        </div>
        <span className="hint">
          Xem ở Thời gian sử dụng (iPhone) hoặc Digital Wellbeing (Android). Hôm nay chưa hết ngày nên web chỉ dùng các ngày đã qua để so sánh.
          {existing ? ` Ngày ${dm(day)} đang là ${existing.minutes} phút.` : ''}
        </span>
      </div>
    </section>
  );
}

function Dashboard({ dx, program }: { dx: Dx; program: DetoxProgram }) {
  const { driftDays, today } = useData();
  const toast = useToast();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const ev = useMemo(
    () => evaluateProgram({ program, days: dx.days, drift: driftDays, urgeDays: dx.urgeDays, today }),
    [program, dx.days, driftDays, dx.urgeDays, today],
  );
  const strip = useMemo(() => weekStrip(program, dx.days, dx.urgeDays, today), [program, dx.days, dx.urgeDays, today]);
  const required = requiredTasks(program.level, program.tier);
  const optional = optionalTasks(program.level, program.tier);
  const earlier = LEVELS.filter((l) => l < program.level).flatMap((l) => tasksOfLevel(l));
  const ctx = { program, days: dx.days, urgeDays: dx.urgeDays };
  const info = TIERS[program.tier];
  const bannerKey = `${ev.action}:${program.level}`;
  const showBanner = dismissed !== bannerKey;
  const todayDone = required.filter((t) => taskDoneOn(t, today, ctx)).length;

  async function go(level: DetoxLevel | null) {
    if (level === null) return;
    const ok = await dx.changeLevel(level);
    if (ok) toast.info(`Đã chuyển sang cấp ${level}.`);
  }

  async function pickLevel(l: DetoxLevel) {
    if (l === program.level) return;
    const beyond = l > info.maxLevel;
    const notes: string[] = [];
    if (beyond) notes.push(`Cấp ${l} cao hơn mức được gợi ý cho bạn.`);
    if (l === 4) notes.push('Cấp 4 là nghỉ hẳn một tuần. Nếu bạn dưới 16 tuổi, hãy nói với người lớn trước.');
    if (notes.length > 0 && !window.confirm(`${notes.join(' ')} Vẫn chuyển sang cấp ${l}?`)) return;
    await go(l);
  }

  async function stop() {
    if (!window.confirm('Dừng chương trình? Lịch sử điểm danh vẫn được giữ và bạn có thể bắt đầu lại bất cứ lúc nào.')) return;
    await dx.stop();
  }

  return (
    <>
      <section className="section dtx-hero" aria-labelledby="dtx-level">
        <div className="dtx-head">
          <div className="dtx-title">
            <span className="dtx-today-ico" aria-hidden="true"><IconPhone size={20} /></span>
            <h2 id="dtx-level">Cấp {program.level}: {LEVEL_NAME[program.level]}</h2>
          </div>
          <span className="pill">{info.label}</span>
        </div>
        <p className="muted">{LEVEL_BLURB[program.level]}</p>
        <LevelStepper level={program.level} max={info.maxLevel} />
        <div className="dtx-strip" role="img" aria-label="7 ngày gần nhất: ngày tròn đã đạt việc bắt buộc">
          {strip.map((s) => (
            <span key={s.day} className="dtx-dot" data-state={s.state} title={`${dm(s.day)}: ${s.state === 'done' ? 'đã đạt' : s.state === 'today' ? 'hôm nay' : s.state === 'missed' ? 'chưa đạt' : 'trước khi vào cấp này'}`}>
              {s.day.slice(8)}
            </span>
          ))}
        </div>
        <p className="hint">
          {ev.stats.eligibleDays === 0
            ? 'Hôm nay là ngày đầu của cấp này. '
            : `Ở cấp này ${ev.stats.eligibleDays} ngày gần đây, đạt ${ev.stats.doneDays}. `}
          Cần ít nhất {info.minDaysAtLevel} ngày ở cấp và 5 ngày đạt để xét sang cấp.
          {ev.stats.medianMin !== null && ev.stats.baselineMin !== null
            ? ` Số phút điện thoại: trung vị ${ev.stats.medianMin} phút mỗi ngày so với ${ev.stats.baselineMin} lúc bắt đầu${ev.stats.reductionPct === null ? '' : ev.stats.reductionPct >= 0 ? ` (giảm ${ev.stats.reductionPct}%)` : ` (tăng ${-ev.stats.reductionPct}%)`}.`
            : ev.stats.baselineMin === null
              ? ' Mức ban đầu sẽ được đo từ 5 ngày đầu có số phút.'
              : ' Chưa đủ số phút để so (cần ít nhất 4 trong 7 ngày gần nhất).'}
        </p>
        {showBanner && (
          <div className="dtx-banner" data-action={ev.action} role="status">
            <b>{ev.headline}</b>
            <span>{ev.detail}</span>
            {(ev.action === 'advance' || ev.action === 'back') && ev.nextLevel !== null && (
              <div className="cluster">
                <button type="button" className="btn btn-sm" onClick={() => void go(ev.nextLevel)}>
                  {ev.action === 'advance' ? `Sang cấp ${ev.nextLevel}` : `Lùi về cấp ${ev.nextLevel}`}
                </button>
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => setDismissed(bannerKey)}>
                  {ev.action === 'advance' ? 'Ở lại thêm' : 'Ở lại cấp này'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="section dtx-card" aria-labelledby="dtx-today">
        <div className="section-head">
          <h2 id="dtx-today">Việc của cấp này</h2>
          <span className="hint">{todayDone}/{required.length} việc bắt buộc hôm nay</span>
        </div>
        <div className="dtx-bar" role="progressbar" aria-valuemin={0} aria-valuemax={required.length} aria-valuenow={todayDone} aria-label="Việc bắt buộc hôm nay">
          <span style={{ width: `${required.length === 0 ? 0 : Math.round((todayDone / required.length) * 100)}%` }} />
        </div>
        {required.map((t) => (
          <TaskCard key={t.id} task={t} done={taskDoneOn(t, today, ctx)} onToggle={() => void dx.toggleTask(t.id)} />
        ))}
        {optional.length > 0 && (
          <details className="dtx-more">
            <summary>Thêm {optional.length} việc, không bắt buộc ở mức của bạn</summary>
            {optional.map((t) => (
              <TaskCard key={t.id} task={t} done={taskDoneOn(t, today, ctx)} onToggle={() => void dx.toggleTask(t.id)} />
            ))}
          </details>
        )}
        {earlier.length > 0 && (
          <details className="dtx-more">
            <summary>Giữ từ các cấp trước</summary>
            <p className="hint">Không tính vào ngày đạt của cấp này, chỉ để bạn nhớ giữ lại.</p>
            {earlier.map((t) => (
              <label key={t.id} className="check-line">
                <input type="checkbox" className="check" checked={taskDoneOn(t, today, ctx)} disabled={t.auto !== undefined} onChange={() => void dx.toggleTask(t.id)} />
                <span>{t.title}</span>
              </label>
            ))}
          </details>
        )}
      </section>

      <CheckIn dx={dx} />

      <section className="section dtx-card" aria-labelledby="dtx-manage">
        <div className="section-head"><h2 id="dtx-manage">Đổi cấp hoặc dừng</h2></div>
        <div className="choice-grid" role="group" aria-label="Đổi cấp">
          {LEVELS.map((l) => (
            <button key={l} type="button" className="choice" aria-pressed={program.level === l} onClick={() => void pickLevel(l)}>
              Cấp {l}
            </button>
          ))}
        </div>
        <p className="hint">Mức của bạn được gợi ý tới cấp {info.maxLevel}. Cấp cao hơn là tự chọn, và web sẽ hỏi lại trước khi chuyển.</p>
        <div>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => void stop()}>Dừng chương trình</button>
        </div>
      </section>

      <SupportBox emphasis={supportEmphasis(program, dx.days)} />
    </>
  );
}

// ---------------------------------------------------------------- trang

export function DetoxPage() {
  const dx = useDetox();
  return (
    <div className="page page-narrow dtx-page">
      <header className="page-head">
        <h1>Trại cai nghiện</h1>
        <p className="muted">
          Nghỉ kỹ thuật số có chủ đích, từng bước nhỏ. Web không chẩn đoán gì, bạn luôn giữ app nhắn tin và YouTube xem video dài, và đổi cấp được bất cứ lúc nào.
        </p>
      </header>

      {dx.status === 'loading' && <p className="hint">Đang tải…</p>}

      {dx.status === 'unavailable' && (
        <div className="notice" role="status">
          <p>
            <b>Tính năng này cần thêm hai bảng trong cơ sở dữ liệu.</b> Chủ web chạy file <code>supabase/migrations/20261204000000_detox.sql</code> trong Supabase (SQL Editor) rồi tải lại trang.
            Các phần khác của web không bị ảnh hưởng.
          </p>
        </div>
      )}

      {dx.status === 'error' && (
        <div className="notice" role="alert">
          <p>Không tải được chương trình: {dx.error}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void dx.reload()}>Thử lại</button>
        </div>
      )}

      {dx.status === 'ready' && (dx.program ? <Dashboard dx={dx} program={dx.program} /> : <Onboarding dx={dx} />)}

      <AboutBox />
      {dx.status === 'ready' && !dx.program && <SupportBox emphasis={false} />}
      <p className="hint">
        Muốn tự đo từng thay đổi trong 14 ngày hoặc xem hướng dẫn cho iPhone và Android? Mở <Link to="/environment">Dọn môi trường</Link>.
      </p>
    </div>
  );
}
