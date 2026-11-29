import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandMark, IconAlert } from '../../components/icons';
import { Notice } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { feasibilityCopy } from '../../engine/copy';
import { assess } from '../../engine/feasibility';
import { planWeek } from '../../engine/planner';
import type { PlanArea } from '../../engine/planner';
import { SOURCE_LABEL } from '../../engine/scrollcopy';
import { ceilTo, fmtMin, minutesOfDay, parseHHMM } from '../../engine/time';
import { DAY_PART_OPTIONS } from '../../lib/areas';
import { parseISODate, weekStartISO } from '../../lib/dates';
import { hoursToMinutes } from '../../lib/format';
import { DEFAULT_PREFS } from '../../lib/prefs';
import { DEFAULT_SHIFTS, PROFILES, profileById, schoolRows, urgePlanFor, workRows } from '../../lib/profiles';
import type { ProfileId, Shift } from '../../lib/profiles';
import type { AreaInput, DayPart, DriftSource, FixedBlock, FixedBlockInput, Prefs } from '../../types';
import { DOW } from '../week/WeekGrid';

const SHIFTS: { value: Shift; label: string }[] = [
  { value: 'none', label: 'Không có lớp' },
  { value: 'morning', label: 'Học sáng' },
  { value: 'afternoon', label: 'Học chiều' },
  { value: 'both', label: 'Cả ngày' },
];
const STEPS = ['Bạn là ai', 'Lịch cố định', 'Mục tiêu', 'Bớt lướt'];
const SCROLL_CHOICES: DriftSource[] = ['feed', 'video', 'game', 'chat'];

export function SetupPage() {
  const data = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [profileId, setProfileId] = useState<ProfileId | null>(null);
  const profile = profileId ? profileById(profileId) : null;
  const mode = profile?.fixed ?? 'none';
  const [picked, setPicked] = useState<AreaInput[]>([]);
  const [custom, setCustom] = useState('');
  const [wake, setWake] = useState('06:30');
  const [sleep, setSleep] = useState('22:00');
  const [trans, setTrans] = useState('30');
  const [best, setBest] = useState<DayPart>('any');
  const [shift, setShift] = useState<Shift[]>(DEFAULT_SHIFTS);
  const [mStart, setMStart] = useState('07:00');
  const [mEnd, setMEnd] = useState('11:30');
  const [aStart, setAStart] = useState('12:30');
  const [aEnd, setAEnd] = useState('17:15');
  const [workDays, setWorkDays] = useState<boolean[]>([true, true, true, true, true, false, false]);
  const [wStart, setWStart] = useState('08:30');
  const [wEnd, setWEnd] = useState('17:30');
  const [hours, setHours] = useState<Record<string, string>>({});
  const [cue, setCue] = useState('');
  const [sources, setSources] = useState<DriftSource[]>([]);
  const [bed, setBed] = useState('23:00');
  const [cap, setCap] = useState(String(DEFAULT_PREFS.leisure_cap_min));
  const [plan, setPlan] = useState('');
  const [planTouched, setPlanTouched] = useState(false);
  const [startStreakNow, setStartStreakNow] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const prefs: Prefs = useMemo(
    () => ({
      ...DEFAULT_PREFS,
      wake_min: parseHHMM(wake) ?? DEFAULT_PREFS.wake_min,
      sleep_min: parseHHMM(sleep) ?? DEFAULT_PREFS.sleep_min,
      transition_min: Math.min(90, Math.max(0, Number(trans) || 0)),
      best_part: best,
      start_cue: cue.trim().slice(0, 160),
      bed_min: parseHHMM(bed) ?? DEFAULT_PREFS.bed_min,
      leisure_cap_min: Math.min(600, Math.max(0, Math.round(Number(cap) || 0))),
      urge_plan: plan.trim().slice(0, 160),
    }),
    [wake, sleep, trans, best, cue, bed, cap, plan],
  );

  const fixedRows: FixedBlockInput[] = useMemo(() => {
    if (mode === 'shifts') return schoolRows(shift, { start: mStart, end: mEnd }, { start: aStart, end: aEnd });
    if (mode === 'work') return workRows(workDays, { start: wStart, end: wEnd });
    return [];
  }, [mode, shift, mStart, mEnd, aStart, aEnd, workDays, wStart, wEnd]);

  const minutes = (name: string): number => {
    const n = Number((hours[name] ?? '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 && n <= 168 ? hoursToMinutes(n) : 0;
  };

  function buildPlan(areaIds: string[], fromDay: string, now?: number) {
    const areas: PlanArea[] = picked.map((a, i) => ({ id: areaIds[i], kind: a.kind, weight: a.weight, preferred_part: a.preferred_part }));
    const targets: Record<string, number> = {};
    picked.forEach((a, i) => (targets[areaIds[i]] = a.kind === 'target' ? minutes(a.name) : 0));
    const fixed: FixedBlock[] = fixedRows.map((r, i) => ({ ...r, id: `tmp${i}` }));
    return planWeek({
      weekStart: weekStartISO(parseISODate(fromDay)),
      fromDay, nowMin: now, areas, targets, done: {}, keep: [], fixed, restDays: new Set(), prefs,
    });
  }

  const todayStr = data.today;
  const previewResult = useMemo(
    () => (step === 2 ? buildPlan(picked.map((a) => a.name), data.weekStart) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, picked, hours, fixedRows, prefs, data.weekStart],
  );
  const feasibility = previewResult ? assess(previewResult, picked.some((a) => a.kind === 'target' && minutes(a.name) > 0)) : null;
  const copy = feasibility ? feasibilityCopy(feasibility) : null;

  function chooseProfile(id: ProfileId) {
    const pr = profileById(id);
    setProfileId(id);
    setPicked([]);
    setHours({});
    setWake(pr.wake);
    setSleep(pr.latest);
    setTrans(String(pr.transition));
    setBest(pr.best);
    setShift(DEFAULT_SHIFTS);
    const latest = parseHHMM(pr.latest) ?? DEFAULT_PREFS.sleep_min;
    setBed(fmtMin(Math.min(1410, Math.max(1080, latest + 45))));
    setError(null);
  }
  function toggleSource(src: DriftSource) {
    const next = sources.includes(src) ? sources.filter((x) => x !== src) : [...sources, src];
    setSources(next);
    if (!planTouched) setPlan(urgePlanFor(next));
  }
  function toggle(s: AreaInput) {
    setPicked((p) => (p.some((x) => x.name === s.name) ? p.filter((x) => x.name !== s.name) : [...p, s]));
  }
  function addCustom() {
    const name = custom.trim();
    if (!name || picked.some((p) => p.name.toLowerCase() === name.toLowerCase())) return;
    setPicked((p) => [...p, { name, color: AREA_COLORS_CYCLE[p.length % AREA_COLORS_CYCLE.length], kind: 'target', weight: 2, preferred_part: 'any' }]);
    setCustom('');
  }

  function next() {
    setError(null);
    if (step === 0 && !profile) return setError('Chọn kiểu gần giống bạn nhất để tiếp tục.');
    if (step === 0 && picked.length === 0) return setError('Chọn hoặc thêm ít nhất một lĩnh vực để tiếp tục.');
    if (step === 1) {
      const w = parseHHMM(wake);
      const s = parseHHMM(sleep);
      if (w === null || s === null || s - w < 240) return setError('Giờ bắt đầu và giờ học muộn nhất cần cách nhau ít nhất 4 tiếng.');
      if (mode === 'work' && workDays.some(Boolean) && fixedRows.length === 0) return setError('Giờ tan làm cần sau giờ vào làm.');
    }
    setStep((v) => v + 1);
  }

  async function finish() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const rows = await data.createAreas(picked);
      if (rows.length !== picked.length) throw new Error('Không tạo được lĩnh vực.');
      if (!(await data.savePrefs({ ...prefs, setup_skipped: false, streak_since: startStreakNow ? new Date().toISOString() : null }))) throw new Error('Không lưu được thiết lập.');
      if (!(await data.addFixedBlocks(fixedRows))) throw new Error('Không lưu được lịch cố định.');
      const goalRows = rows.map((a, i) => ({ area_id: a.id, target_minutes: picked[i].kind === 'limit' ? hoursToMinutes(Number((hours[picked[i].name] ?? '').replace(',', '.')) || 0) : minutes(picked[i].name) }));
      if (!(await data.saveGoals(goalRows))) throw new Error('Không lưu được mục tiêu.');
      const result = buildPlan(rows.map((a) => a.id), todayStr, ceilTo(minutesOfDay(new Date()), 5));
      await data.replacePlan(todayStr, result.blocks);
      toast.info('Đã thiết lập xong. Đây là tuần của bạn.');
      navigate('/week', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    await data.savePrefs({ setup_skipped: true });
    navigate('/', { replace: true });
  }

  if (data.areas.length > 0) {
    return (
      <div className="setup">
        <Notice tone="ok" title="Bạn đã thiết lập xong">
          Lĩnh vực và mục tiêu nằm ở mục Mục tiêu, lịch cố định nằm ở mục Tuần.
        </Notice>
        <div className="cluster">
          <Link to="/" className="btn btn-primary">Về trang Hôm nay</Link>
          <Link to="/goals" className="btn btn-secondary">Mục tiêu</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="setup">
      <header className="stack-sm">
        <div className="brand" style={{ padding: 0 }}>
          <BrandMark />
          Lịch học
        </div>
        <h1>Thiết lập của bạn</h1>
        <p className="muted">Bốn bước ngắn để web hiểu thời gian thật của bạn, xếp lịch cho vừa sức và giúp bạn bớt lướt vô thức. Mỗi người một khác nên mọi thứ đều đổi được sau.</p>
        <ol className="steps" aria-label="Các bước">
          {STEPS.map((s, i) => (
            <li key={s} className="step-pill" aria-current={i === step ? 'step' : undefined}>
              {i + 1}. {s}
            </li>
          ))}
        </ol>
      </header>

      {step === 0 && (
        <section className="stack" aria-label="Bạn là ai">
          <div className="stack-sm">
            <h2>Bạn đang ở giai đoạn nào?</h2>
            <div className="choice-grid" role="group" aria-label="Kiểu người dùng">
              {PROFILES.map((p) => (
                <button key={p.id} type="button" className="choice" aria-pressed={profileId === p.id} onClick={() => chooseProfile(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
            {profile && <p className="hint">{profile.hint}</p>}
          </div>
          {profile && (
            <div className="stack-sm">
              <h2>Bạn muốn dành thời gian cho những việc gì?</h2>
              <div className="choice-grid">
                {profile.areas.map((s) => (
                  <button key={s.name} type="button" className="choice" aria-pressed={picked.some((p) => p.name === s.name)} onClick={() => toggle(s)}>
                    {s.name}
                  </button>
                ))}
                {picked.filter((p) => !profile.areas.some((s) => s.name === p.name)).map((p) => (
                  <button key={p.name} type="button" className="choice" aria-pressed onClick={() => toggle(p)}>
                    {p.name}
                  </button>
                ))}
              </div>
              <div className="quick-add-row">
                <label className="sr-only" htmlFor="custom-area">Tên lĩnh vực khác</label>
                <input
                  id="custom-area"
                  className="input"
                  value={custom}
                  maxLength={60}
                  placeholder="Lĩnh vực khác của bạn"
                  onChange={(e) => setCustom(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addCustom();
                    }
                  }}
                />
                <button type="button" className="btn btn-secondary" onClick={addCustom} disabled={custom.trim() === ''}>Thêm</button>
              </div>
            </div>
          )}
        </section>
      )}

      {step === 1 && (
        <section className="stack" aria-label="Lịch cố định">
          <div className="stack-sm">
            <h2>Ngày của bạn bắt đầu và kết thúc lúc nào?</h2>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="u-wake">Bắt đầu ngày lúc</label>
                <input id="u-wake" type="time" step={300} className="input" value={wake} onChange={(e) => setWake(e.target.value)} />
              </div>
              <div className="field">
                <label className="label" htmlFor="u-sleep">Học muộn nhất đến</label>
                <input id="u-sleep" type="time" step={300} className="input" value={sleep} onChange={(e) => setSleep(e.target.value)} />
              </div>
              <div className="field">
                <label className="label" htmlFor="u-trans">Chuẩn bị và đi lại (phút)</label>
                <input id="u-trans" className="input" inputMode="numeric" value={trans} onChange={(e) => setTrans(e.target.value.replace(/[^\d]/g, ''))} />
              </div>
            </div>
          </div>
          {mode === 'shifts' && (
            <div className="stack-sm">
              <h2>Lịch học ở trường</h2>
              <p className="muted">Chọn từng ngày: có lớp buổi nào. Web chỉ xếp giờ tự học vào phần còn lại, kể cả buổi sáng của ngày học chiều.</p>
              <div className="day-config">
                {DOW.map((d, i) => (
                  <div key={d} className="day-config-row">
                    <b>{d}</b>
                    <select className="select input-sm" aria-label={`Lịch học ngày ${d}`} value={shift[i]} onChange={(e) => setShift((s) => s.map((v, j) => (j === i ? (e.target.value as Shift) : v)))}>
                      {SHIFTS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <div className="form-row">
                <div className="field">
                  <span className="label">Buổi sáng</span>
                  <div className="cluster">
                    <input type="time" step={300} className="input input-sm" aria-label="Giờ vào lớp buổi sáng" value={mStart} onChange={(e) => setMStart(e.target.value)} />
                    <span className="muted">đến</span>
                    <input type="time" step={300} className="input input-sm" aria-label="Giờ tan học buổi sáng" value={mEnd} onChange={(e) => setMEnd(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <span className="label">Buổi chiều</span>
                  <div className="cluster">
                    <input type="time" step={300} className="input input-sm" aria-label="Giờ vào lớp buổi chiều" value={aStart} onChange={(e) => setAStart(e.target.value)} />
                    <span className="muted">đến</span>
                    <input type="time" step={300} className="input input-sm" aria-label="Giờ tan học buổi chiều" value={aEnd} onChange={(e) => setAEnd(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>
          )}
          {mode === 'work' && (
            <div className="stack-sm">
              <h2>Giờ làm việc</h2>
              <p className="muted">Chọn các ngày bạn đi làm. Web chỉ xếp giờ học vào phần còn lại, kể cả buổi sáng sớm và buổi tối.</p>
              <div className="choice-grid" role="group" aria-label="Các ngày đi làm">
                {DOW.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    className="choice"
                    aria-pressed={workDays[i]}
                    onClick={() => setWorkDays((w) => w.map((v, j) => (j === i ? !v : v)))}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <div className="cluster">
                <input type="time" step={300} className="input input-sm" aria-label="Giờ vào làm" value={wStart} onChange={(e) => setWStart(e.target.value)} />
                <span className="muted">đến</span>
                <input type="time" step={300} className="input input-sm" aria-label="Giờ tan làm" value={wEnd} onChange={(e) => setWEnd(e.target.value)} />
              </div>
            </div>
          )}
          {mode === 'none' && (
            <div className="stack-sm">
              <h2>Lịch cố định</h2>
              <p className="muted">Bạn chưa có lịch cố định nào. Có lớp học hoặc giờ làm thì thêm ở mục Tuần sau khi thiết lập xong.</p>
            </div>
          )}
          <div className="field">
            <label className="label" htmlFor="u-best">Bạn tỉnh táo nhất vào lúc nào?</label>
            <select id="u-best" className="select" value={best} onChange={(e) => setBest(e.target.value as DayPart)}>
              <option value="any">Chưa rõ</option>
              {DAY_PART_OPTIONS.filter((p) => p.key !== 'any').map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
            <span className="hint">Không chắc thì để Chưa rõ. Mỗi người một khác, web sẽ học dần từ các phiên của bạn.</span>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="stack" aria-label="Mục tiêu tuần">
          <div className="stack-sm">
            <h2>Mỗi tuần bạn muốn học bao nhiêu giờ?</h2>
            {picked.map((a) => (
              <div key={a.name} className="goal-row">
                <div className="row-title">{a.name}</div>
                <div className="field">
                  <label className="label" htmlFor={`h-${a.name}`}>{a.kind === 'limit' ? 'Giới hạn (giờ/tuần)' : 'Mục tiêu (giờ/tuần)'}</label>
                  <div className="input-unit">
                    <input id={`h-${a.name}`} className="input" inputMode="decimal" value={hours[a.name] ?? ''} onChange={(e) => setHours((h) => ({ ...h, [a.name]: e.target.value }))} />
                    <span>giờ</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {copy && (
            <Notice tone={feasibility?.status === 'ok' || feasibility?.status === 'done' ? 'ok' : feasibility?.status === 'empty' ? 'plain' : 'warn'} title={copy.title}>
              {copy.body}
            </Notice>
          )}
          <div className="field">
            <label className="label" htmlFor="u-cue">Tín hiệu bắt đầu (không bắt buộc)</label>
            <textarea id="u-cue" className="textarea" value={cue} maxLength={160} placeholder="Khi uống xong cốc nước buổi sáng, mình ngồi vào bàn và mở bài đầu tiên." onChange={(e) => setCue(e.target.value)} />
            <span className="hint">Một câu &quot;Khi … thì …&quot; giúp việc bắt đầu bớt phải nghĩ. Web sẽ nhắc lại câu này mỗi lần bạn chuẩn bị học.</span>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="stack" aria-label="Bớt lướt vô thức">
          <div className="stack-sm">
            <h2>Điều gì hay kéo bạn đi mất thời gian?</h2>
            <p className="muted">
              Web không chặn được ứng dụng khác. Nó giúp bạn dừng vài giây trước khi lướt, ghi lại và nhìn ra mẫu hình của chính bạn. Bỏ qua bước này cũng được, thêm sau ở Cài đặt.
            </p>
            <div className="choice-grid" role="group" aria-label="Thứ hay kéo bạn đi">
              {SCROLL_CHOICES.map((src) => (
                <button key={src} type="button" className="choice" aria-pressed={sources.includes(src)} onClick={() => toggleSource(src)}>
                  {SOURCE_LABEL[src]}
                </button>
              ))}
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="u-bed">Giờ đi ngủ mong muốn</label>
              <input id="u-bed" type="time" step={300} className="input" value={bed} onChange={(e) => setBed(e.target.value)} />
              <span className="hint">Trước giờ này web nhắc bạn hạ nhịp và viết việc cho ngày mai.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="u-cap">Quỹ lướt mỗi ngày (phút)</label>
              <input id="u-cap" className="input" inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/[^\d]/g, ''))} />
              <span className="hint">Điền 0 để tắt. Chỉ nhắc nhẹ, không khóa gì. Nên bắt đầu bằng mức bạn thật sự đạt được rồi giảm dần.</span>
            </div>
          </div>
          <label className="row" style={{ padding: 0 }}>
            <input type="checkbox" className="check" checked={startStreakNow} onChange={(e) => setStartStreakNow(e.target.checked)} />
            <span>
              Bắt đầu chuỗi không lướt từ bây giờ
              <span className="hint" style={{ display: 'block' }}>
                Không lướt Facebook, TikTok, Reels, Shorts… càng lâu càng tốt. Lỡ lướt thì quay lại thừa nhận và đặt về 0, kỷ lục của bạn vẫn được giữ.
              </span>
            </span>
          </label>
          <div className="field">
            <label className="label" htmlFor="u-plan">Kế hoạch "Khi … thì …" lúc muốn lướt (không bắt buộc)</label>
            <textarea
              id="u-plan"
              className="textarea"
              value={plan}
              maxLength={160}
              placeholder="Khi mình muốn mở video ngắn vì chán, mình sẽ uống một cốc nước rồi làm một việc nhỏ."
              onChange={(e) => {
                setPlan(e.target.value);
                setPlanTouched(true);
              }}
            />
            <span className="hint">Câu này hiện ở trang Khoan đã đúng lúc bạn muốn lướt.</span>
          </div>
        </section>
      )}

      {error && (
        <p className="field-error" role="alert">
          <IconAlert size={16} />
          {error}
        </p>
      )}

      <div className="form-actions" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-quiet" onClick={() => void skip()}>Để sau</button>
        <div className="cluster">
          {step > 0 && <button type="button" className="btn btn-secondary" onClick={() => setStep((v) => v - 1)}>Quay lại</button>}
          {step < 3 ? (
            <button type="button" className="btn btn-primary" onClick={next}>Tiếp tục</button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => void finish()} disabled={busy}>{busy ? 'Đang thiết lập…' : 'Xếp lịch tuần'}</button>
          )}
        </div>
      </div>
    </div>
  );
}

const AREA_COLORS_CYCLE = ['blue', 'teal', 'amber', 'green', 'sky', 'orange', 'rose', 'slate'] as const;
