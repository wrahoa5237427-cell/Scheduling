import { DetoxSlot } from '../detox/DetoxSlot';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { IconBreath, IconCheck, IconMoon, IconPlay } from '../../components/icons';
import { Meter, Notice, Segmented } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { CLOSED_DAY_COPY, REST_DAY_COPY, deadlineCopy, returnCopy } from '../../engine/copy';
import { buildToday, fitToMinutes, sortByEnergy } from '../../engine/today';
import type { TodayView } from '../../engine/today';
import { blockStates } from '../../engine/blocks';
import { inRiskWindow, riskWindow, windDown } from '../../engine/drift';
import { estimateBias } from '../../engine/estimates';
import { RISK_COPY, WIND_DOWN_COPY } from '../../engine/scrollcopy';
import { fmtMin, minutesOfDay, spanText } from '../../engine/time';
import { areaMap, colorVars } from '../../lib/areas';
import { addDays, formatDateLong, parseISODate } from '../../lib/dates';
import { formatMinutes } from '../../lib/format';
import { effectiveTargets, sumByArea } from '../../lib/stats';
import { useNow } from '../../lib/useNow';
import type { Area, Energy, Task } from '../../types';
import { CountdownStrip } from '../countdown/CountdownStrip';
import { ScrollBlock } from '../drift/ScrollBlock';
import { StreakBlock } from '../streak/StreakBlock';
import { QuickAdd } from '../tasks/QuickAdd';
import { TaskDialog } from '../tasks/TaskDialog';
import { TaskRow } from '../tasks/TaskRow';
import { DayItinerary } from './DayItinerary';
import { DayRibbon } from './DayRibbon';
import type { CSSProperties } from 'react';

const ENERGY: { value: Energy; label: string }[] = [
  { value: 'tired', label: 'Mệt' },
  { value: 'ok', label: 'Vừa' },
  { value: 'alert', label: 'Tỉnh' },
];
const FIT: { value: number; label: string }[] = [5, 15, 30, 60].map((m) => ({ value: m, label: `${m} phút` }));

function stateText(view: TodayView): string {
  const p = view.primary;
  if (!p) return '';
  if (view.primaryState === 'now') return 'Đang trong khung giờ này';
  if (view.primaryState === 'soon') return `Bắt đầu sau ${spanText(view.minutesToPrimary ?? 0)}`;
  if (view.primaryState === 'later') return `Bắt đầu lúc ${fmtMin(p.startMin ?? 0)}`;
  return p.minutes ? `Ước lượng ${p.minutes} phút` : 'Chưa ước lượng thời gian';
}

export function TodayPage() {
  const data = useData();
  const { areas, allAreas, tasks, plan, fixedBlocks, dayStates, entries, restDays, prefs, today, weekStart, goals, thoughts } = data;
  const now = useNow();
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const bias = useMemo(() => estimateBias(tasks, entries)?.ratio ?? null, [tasks, entries]);
  const view = useMemo(
    () => buildToday({ now, today, tasks, plan, fixed: fixedBlocks, dayStates, entries, restDays, prefs, bias }),
    [now, today, tasks, plan, fixedBlocks, dayStates, entries, restDays, prefs, bias],
  );
  const nowMin = minutesOfDay(now);
  const states = useMemo(
    () => blockStates(plan.filter((b) => b.day === today), entries, today, nowMin),
    [plan, entries, today, nowMin],
  );
  const [fit, setFit] = useState<number | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState('');
  const [tomorrow, setTomorrow] = useState('');
  const [deviceMin, setDeviceMin] = useState('');
  const [thought, setThought] = useState('');
  const wd = windDown(prefs, nowMin);
  const risk = useMemo(() => riskWindow(data.driftLogs, data.urges, today), [data.driftLogs, data.urges, today]);
  const atRisk = inRiskWindow(nowMin, risk);

  const targets = useMemo(() => effectiveTargets(goals, weekStart), [goals, weekStart]);
  const weekSec = useMemo(
    () => sumByArea(entries, parseISODate(weekStart), parseISODate(addDays(weekStart, 7))),
    [entries, weekStart],
  );
  const todaySec = useMemo(
    () => sumByArea(entries, parseISODate(today), parseISODate(addDays(today, 1))),
    [entries, today],
  );
  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const fitResult = useMemo(() => {
    if (fit === null) return null;
    const open = tasks.filter((t) => t.status === 'TODO' && (t.due_date === null || t.due_date <= today));
    const items = sortByEnergy(open, view.energy).map((t) => ({ task: t, minutes: t.estimated_minutes }));
    return fitToMinutes(items, fit, bias);
  }, [fit, tasks, today, view.energy, bias]);

  if (areas.length === 0 && !prefs.setup_skipped) return <Navigate to="/setup" replace />;

  const primaryTask = view.primary?.kind === 'task' ? taskById.get(view.primary.id) : undefined;
  const primaryArea = view.primary ? areaById.get(view.primary.area_id) : undefined;
  const primaryTitle = view.primary ? view.primary.title || primaryArea?.name || 'Khối học' : '';
  const startHref = !view.primary
    ? '/focus'
    : view.primary.kind === 'task'
      ? `/focus?task=${view.primary.id}`
      : `/focus?block=${view.primary.id}${view.suggestions[0] ? `&task=${view.suggestions[0].id}` : ''}`;
  const cue = view.lastStep
    ? { label: 'Bước đầu tiên bạn đã ghi', text: view.lastStep }
    : prefs.start_cue
      ? { label: 'Tín hiệu bắt đầu của bạn', text: prefs.start_cue }
      : null;
  const hasPlanThisWeek = plan.some((b) => b.day >= weekStart && b.day <= addDays(weekStart, 6));
  const hasRibbon = fixedBlocks.length > 0 || plan.some((b) => b.day === today);

  const listTasks: Task[] = (fitResult ? fitResult.fits.map((f) => f.task) : view.list.map((i) => taskById.get(i.id))).filter(
    (t): t is Task => t !== undefined,
  );
  const targetAreas = areas.filter((a) => a.kind === 'target' && (targets[a.id] ?? 0) > 0);
  const limitAreas = areas.filter((a) => a.kind === 'limit' && (targets[a.id] ?? 0) > 0);
  const studiedAreas = allAreas.filter((a) => (todaySec[a.id] ?? 0) > 0);

  async function closeDay(e: FormEvent) {
    e.preventDefault();
    const ok = await data.setDayState({ closed_at: new Date().toISOString(), next_step: note.trim() === '' ? null : note.trim().slice(0, 200) });
    if (!ok) return;
    // Hai phần dưới đều không bắt buộc và không chặn việc đóng ngày nếu lỗi.
    const m = Math.round(Number(deviceMin));
    if (deviceMin.trim() !== '' && m >= 0 && m <= 1440) await data.saveDriftDay(today, m, null);
    const titles = tomorrow.split('\n').map((x) => x.trim().slice(0, 100)).filter((x) => x !== '').slice(0, 5);
    const areaId = entries[0]?.area_id ?? areas[0]?.id;
    if (areaId) {
      for (const title of titles) {
        await data.createTask({ title, description: null, area_id: areaId, project_id: null, priority: 'MEDIUM', due_date: addDays(today, 1), estimated_minutes: null });
      }
    }
    setTomorrow('');
    setDeviceMin('');
    setClosing(false);
  }
  async function addThought(e: FormEvent) {
    e.preventDefault();
    if (await data.addThought(thought)) setThought('');
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Hôm nay</h1>
          <p className="page-sub">{formatDateLong(today)}</p>
        </div>
        {view.phase === 'active' && (
          <div className="head-actions">
            <div className="cluster">
              <span className="muted">Năng lượng</span>
              <Segmented
                label="Năng lượng hôm nay"
                options={ENERGY}
                value={view.energy}
                allowClear
                onChange={(v) => void data.setDayState({ energy: v })}
              />
            </div>
            <Link to="/pause?from=today" className="btn btn-quiet">
              <IconBreath size={18} />
              Mình đang muốn lướt
            </Link>
            <button type="button" className="btn btn-quiet" onClick={() => void data.setDayState({ rest: true })}>
              <IconMoon size={18} />
              Nghỉ hôm nay
            </button>
          </div>
        )}
      </header>

      <div className="cols">
        <div className="stack">
          {view.phase === 'rest' && (
            <Notice tone="plain" title="Ngày nghỉ" actions={<button type="button" className="btn btn-secondary btn-sm" onClick={() => void data.setDayState({ rest: false })}>Hủy ngày nghỉ</button>}>
              {REST_DAY_COPY}
            </Notice>
          )}

          {view.phase === 'closed' && (
            <Notice tone="ok" title="Xong cho hôm nay" actions={<button type="button" className="btn btn-secondary btn-sm" onClick={() => void data.setDayState({ closed_at: null })}>Mở lại ngày</button>}>
              {CLOSED_DAY_COPY}
              {dayStates.find((d) => d.day === today)?.next_step ? ` Mai bạn bắt đầu từ: ${dayStates.find((d) => d.day === today)?.next_step}` : ''}
            </Notice>
          )}

          {view.phase === 'active' && view.returnNotice && (
            <Notice tone="plain" title={returnCopy(view.returnNotice).title}>
              {returnCopy(view.returnNotice).body}
            </Notice>
          )}

          {view.phase === 'active' && wd.state === 'active' && (
            <Notice
              tone="plain"
              title={WIND_DOWN_COPY.title}
              actions={
                !closing ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setClosing(true);
                      window.setTimeout(() => document.getElementById('close-note')?.focus(), 0);
                    }}
                  >
                    Viết việc cho mai
                  </button>
                ) : undefined
              }
            >
              {WIND_DOWN_COPY.body(wd.minutesToBed)}
            </Notice>
          )}
          {view.phase === 'active' && wd.state === 'night' && (
            <Notice tone="plain" title="Quá giờ ngủ bạn đặt">
              {WIND_DOWN_COPY.night}
            </Notice>
          )}
          {view.phase === 'active' && wd.state !== 'active' && wd.state !== 'night' && atRisk && risk && (
            <Notice
              tone="plain"
              title={RISK_COPY.title}
              actions={<Link to="/pause?from=today" className="btn btn-secondary btn-sm">Mở Khoan đã</Link>}
            >
              {RISK_COPY.body(Math.round(risk.share * 100), fmtMin(risk.startMin), fmtMin((risk.startMin + risk.lenMin) % 1440))}
            </Notice>
          )}

          {view.phase === 'active' && (
            <section className="next" aria-label="Việc tiếp theo">
              {view.primary ? (
                <>
                  <h2 className="next-title">{primaryTitle}</h2>
                  <div className="next-meta">
                    <span className="pill" style={primaryArea ? (colorVars(primaryArea.color) as CSSProperties) : undefined}>
                      {primaryArea?.name ?? 'Không rõ'}
                    </span>
                    {view.primary.startMin !== null && view.primary.endMin !== null && (
                      <span className="num">
                        {fmtMin(view.primary.startMin)} đến {fmtMin(view.primary.endMin)}
                      </span>
                    )}
                    {view.primary.kind === 'block' && view.primary.minutes && <span>{view.primary.minutes} phút</span>}
                    <span>{stateText(view)}</span>
                    {primaryTask?.due_date && view.primary.kind === 'task' && <span className="num">Hạn {primaryTask.due_date.slice(8)}/{primaryTask.due_date.slice(5, 7)}</span>}
                  </div>
                  {cue && (
                    <p className="next-cue">
                      <b>{cue.label}</b>
                      <span>{cue.text}</span>
                    </p>
                  )}
                  {view.suggestions.length > 0 && view.primary.kind === 'block' && (
                    <div className="next-suggest">
                      <b>Gợi ý trong khối này</b>
                      <ul>
                        {view.suggestions.map((t) => (
                          <li key={t.id}>
                            <span>{t.title}</span>
                            <span className="muted num">{t.estimated_minutes ? `${t.estimated_minutes} phút` : 'chưa ước lượng'}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="next-actions">
                    <Link to={startHref} className="btn btn-primary btn-lg">
                      <IconPlay size={20} />
                      Bắt đầu
                    </Link>
                  </div>
                </>
              ) : (
                <EmptyState
                  title={hasPlanThisWeek ? 'Hôm nay không còn khối học nào' : 'Chưa có kế hoạch cho tuần này'}
                  action={
                    <Link to="/week" className="btn btn-primary">
                      {hasPlanThisWeek ? 'Xem tuần' : 'Xếp lịch tuần'}
                    </Link>
                  }
                >
                  {hasPlanThisWeek
                    ? 'Bạn có thể thêm một việc nhỏ ở bên dưới, hoặc nghỉ ngơi.'
                    : 'Web sẽ xếp các lĩnh vực của bạn vào khoảng trống thật trong tuần.'}
                </EmptyState>
              )}
            </section>
          )}

          <CountdownStrip />

          <DetoxSlot />

          {hasRibbon && view.phase !== 'rest' && (
            <section className="section" aria-label="Dải thời gian trong ngày">
              <DayRibbon day={today} fixed={fixedBlocks} plan={plan} states={states} areaById={areaById} prefs={prefs} nowMin={nowMin} />
              {view.deadline && <p className="deadline">{deadlineCopy(view.deadline)}</p>}
            </section>
          )}

          {hasRibbon && view.phase !== 'rest' && (
            <DayItinerary day={today} fixed={fixedBlocks} plan={plan} states={states} areaById={areaById} prefs={prefs} nowMin={nowMin} />
          )}

          {view.phase === 'active' && (
            <section className="section" aria-label="Việc hôm nay">
              <div className="section-head">
                <h2>Việc hôm nay</h2>
                {view.moreCount > 0 && fit === null && (
                  <Link to="/tasks" className="muted num">
                    còn {view.moreCount} việc khác
                  </Link>
                )}
              </div>
              <div className="cluster">
                <span className="label">Bạn có bao nhiêu phút?</span>
                <Segmented label="Số phút rảnh" options={FIT} value={fit} allowClear onChange={setFit} />
              </div>
              {fitResult && fitResult.fits.length === 0 && (
                <Notice tone="plain">
                  {fitResult.smallest
                    ? `Chưa có việc nào vừa ${fit} phút. Việc ngắn nhất là "${fitResult.smallest.task.title}"; bạn có thể chỉ làm bước đầu tiên của nó.`
                    : 'Chưa có việc nào để xếp vào khoảng này.'}
                </Notice>
              )}
              {listTasks.length > 0 ? (
                <ul className="rows">
                  {listTasks.map((t) => (
                    <TaskRow key={t.id} task={t} area={areaById.get(t.area_id)} today={today} onToggle={(done) => void data.setTaskDone(t.id, done)} onEdit={() => setEditing(t)} />
                  ))}
                </ul>
              ) : (
                fitResult === null && <p className="muted">Không có việc nào đến hạn. Thêm một việc nhỏ nếu bạn muốn.</p>
              )}
              <QuickAdd defaultDue={today} />
            </section>
          )}

          {view.phase === 'active' && (
            <section className="section" aria-label="Kết thúc ngày">
              {closing ? (
                <form className="form" onSubmit={closeDay}>
                  <div className="field">
                    <label className="label" htmlFor="close-note">Mai bắt đầu từ đâu?</label>
                    <textarea id="close-note" className="textarea" value={note} maxLength={200} placeholder="Ví dụ: Làm tiếp bài 3 trang 12" onChange={(e) => setNote(e.target.value)} data-autofocus />
                    <span className="hint">Ghi sẵn một bước nhỏ giúp ngày mai bắt đầu dễ hơn.</span>
                  </div>
                  {areas.length > 0 && (
                    <div className="field">
                      <label className="label" htmlFor="close-tomorrow">Việc cần nhớ cho ngày mai</label>
                      <textarea id="close-tomorrow" className="textarea" rows={3} value={tomorrow} placeholder={'Mỗi dòng một việc, tối đa 5 việc'} onChange={(e) => setTomorrow(e.target.value)} />
                      <span className="hint">Viết cụ thể. Các việc này thành việc có hạn là ngày mai, đầu óc đỡ phải nhớ.</span>
                    </div>
                  )}
                  <div className="field">
                    <label className="label" htmlFor="close-device">Điện thoại báo hôm nay bạn lướt mạng xã hội và video bao lâu?</label>
                    <div className="input-unit">
                      <input id="close-device" className="input" type="number" inputMode="numeric" min={0} max={1440} value={deviceMin} onChange={(e) => setDeviceMin(e.target.value)} />
                      <span>phút</span>
                    </div>
                    <span className="hint">Không bắt buộc. Xem ở Thời gian sử dụng (iPhone) hoặc Digital Wellbeing (Android). Con số này chính xác hơn trí nhớ.</span>
                  </div>
                  <div className="form-actions">
                    <button type="button" className="btn btn-quiet" onClick={() => setClosing(false)}>Để sau</button>
                    <button type="submit" className="btn btn-primary">Xong cho hôm nay</button>
                  </div>
                </form>
              ) : (
                <div>
                  <button type="button" className="btn btn-secondary" onClick={() => setClosing(true)}>
                    <IconCheck size={18} />
                    Xong cho hôm nay
                  </button>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="stack-sm" aria-label="Tóm tắt">
          <div className="side-block">
            <div className="big-line">
              <h2>Đã học hôm nay</h2>
              <b>{view.studiedMin > 0 ? formatMinutes(view.studiedMin) : '0 phút'}</b>
            </div>
            {studiedAreas.length > 0 && (
              <div className="stack-sm">
                {studiedAreas.map((a: Area) => (
                  <Meter key={a.id} label={a.name} area={a} value={todaySec[a.id] ?? 0} max={Math.max(todaySec[a.id] ?? 0, 1)} valueText={formatMinutes(Math.round((todaySec[a.id] ?? 0) / 60))} />
                ))}
              </div>
            )}
          </div>

          {(targetAreas.length > 0 || limitAreas.length > 0) && (
            <div className="side-block">
              <div className="section-head">
                <h2>Tuần này</h2>
                <Link to="/week" className="muted">Xem tuần</Link>
              </div>
              <div className="stack-sm">
                {targetAreas.map((a) => {
                  const done = Math.round((weekSec[a.id] ?? 0) / 60);
                  const target = targets[a.id] ?? 0;
                  return <Meter key={a.id} label={a.name} area={a} value={done} max={target} valueText={`${formatMinutes(done)} / ${formatMinutes(target)}`} />;
                })}
                {limitAreas.map((a) => {
                  const used = Math.round((weekSec[a.id] ?? 0) / 60);
                  const cap = targets[a.id] ?? 0;
                  return (
                    <Meter
                      key={a.id}
                      label={`${a.name} (giới hạn)`}
                      area={a}
                      value={used}
                      max={cap}
                      valueText={`${formatMinutes(used)} / ${formatMinutes(cap)}`}
                      foot={used >= cap ? 'Đã dùng hết phần giới hạn của tuần này. Đây chỉ là nhắc nhẹ, không khóa gì cả.' : undefined}
                    />
                  );
                })}
              </div>
            </div>
          )}

          <StreakBlock />

          <ScrollBlock />

          <div className="side-block">
            <h2>Thùng ý nghĩ</h2>
            <p className="hint">Có ý gì chen vào lúc đang học? Ghi nhanh ở đây rồi quay lại, xử lý sau.</p>
            <form className="quick-add-row" onSubmit={addThought}>
              <label className="sr-only" htmlFor="thought">Ý nghĩ mới</label>
              <input id="thought" className="input" value={thought} maxLength={500} onChange={(e) => setThought(e.target.value)} placeholder="Ghi nhanh một ý" />
              <button type="submit" className="btn btn-secondary" disabled={thought.trim() === ''}>Ghi</button>
            </form>
            {thoughts.length > 0 && (
              <ul className="thought-list">
                {thoughts.slice(0, 6).map((t) => (
                  <li key={t.id}>
                    <span>{t.body}</span>
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => void data.resolveThought(t.id)}>Xong</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
      <TaskDialog open={editing !== null} task={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
