import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { EffortHeatmap } from './EffortHeatmap';
import { ScrollSection } from './ScrollSection';
import { Notice } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { forecastCopy } from '../../engine/copy';
import { MIN_BIAS_SAMPLES, estimateBias } from '../../engine/estimates';
import { forecastCompletion } from '../../engine/forecast';
import { MIN_PART_SESSIONS, MIN_TOTAL_SESSIONS, MIN_YIELD_SAMPLES, observations, outcomeCounts, partStats, yieldFactor } from '../../engine/insights';
import { adjustTargets, reviewCopy, reviewWeek } from '../../engine/review';
import { weeklyRhythm } from '../../engine/rhythm';
import { DEFAULT_TASK_MIN } from '../../engine/today';
import { partLabel } from '../../engine/time';
import { areaMap } from '../../lib/areas';
import { addDays, formatDueLabel, formatTimeOfDay, formatWeekRange, parseISODate, toISODate } from '../../lib/dates';
import { formatDuration } from '../../lib/format';
import { effectiveTargets, minutesByDay, sumByArea } from '../../lib/stats';

const OUTCOME_LABEL = { done: 'Xong', partial: 'Một phần', wandering: 'Lan man' } as const;

export function ProgressPage() {
  const { entries, tasks, restDays, prefs, today, allAreas, removeEntry, addEntry, goals, weekStart, areas, saveGoals } = useData();
  const toast = useToast();
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const byDay = useMemo(() => minutesByDay(entries), [entries]);
  const rhythm = useMemo(() => weeklyRhythm(byDay, restDays, today, 8, prefs.study_days_target), [byDay, restDays, today, prefs.study_days_target]);
  const nowMs = Date.now();
  const y = useMemo(() => yieldFactor(entries, nowMs), [entries, nowMs]);
  const counts = useMemo(() => outcomeCounts(entries), [entries]);
  const parts = useMemo(() => partStats(entries), [entries]);
  const thisWeek = rhythm[rhythm.length - 1];
  const notes = useMemo(
    () => observations({ entries, nowMs, daysThisWeek: thisWeek?.daysStudied ?? 0, targetDays: thisWeek?.target ?? 0 }),
    [entries, nowMs, thisWeek],
  );
  const backlog = useMemo(() => {
    const open = tasks.filter((t) => t.status === 'TODO');
    const minutes = open.reduce((s, t) => s + (t.estimated_minutes ?? DEFAULT_TASK_MIN), 0);
    return { count: open.length, minutes, forecast: forecastCompletion({ remainingMin: minutes, minutesByDay: byDay, today }) };
  }, [tasks, byDay, today]);
  const bias = useMemo(() => estimateBias(tasks, entries), [tasks, entries]);
  const recent = entries.slice(0, 8);

  const lastWs = addDays(weekStart, -7);
  const review = useMemo(() => {
    const sec = sumByArea(entries, parseISODate(lastWs), parseISODate(weekStart));
    const done: Record<string, number> = {};
    for (const [id, s] of Object.entries(sec)) done[id] = Math.round(s / 60);
    return reviewWeek(effectiveTargets(goals, lastWs), done, areas.filter((a) => a.kind === 'target').map((a) => a.id));
  }, [entries, goals, lastWs, weekStart, areas]);
  const reviewKey = `lichhoc:v2:review:${weekStart}`;
  const [reviewed, setReviewed] = useState(() => {
    try {
      return localStorage.getItem(reviewKey) === '1';
    } catch {
      return false;
    }
  });
  async function applyReview(factor: number) {
    if (factor !== 1) {
      const current = effectiveTargets(goals, weekStart);
      const subset: Record<string, number> = {};
      for (const a of areas) if (a.kind === 'target' && (current[a.id] ?? 0) > 0) subset[a.id] = current[a.id] ?? 0;
      const next = adjustTargets(subset, factor);
      const ok = await saveGoals(Object.entries(next).map(([area_id, target_minutes]) => ({ area_id, target_minutes })));
      if (!ok) return;
      toast.info(factor < 1 ? 'Đã giảm mục tiêu tuần này 10%.' : 'Đã tăng mục tiêu tuần này 10%.');
    }
    try {
      localStorage.setItem(reviewKey, '1');
    } catch {
      /* bỏ qua: chỉ để không hỏi lại trong tuần */
    }
    setReviewed(true);
  }
  const reviewText = review ? reviewCopy(review) : null;

  if (entries.length === 0) {
    return (
      <div className="page page-narrow">
        <header className="page-head"><h1>Tiến độ</h1></header>
        <EmptyState title="Chưa có phiên học nào" action={<Link to="/focus" className="btn btn-primary">Bắt đầu một phiên</Link>}>
          Sau vài phiên học, trang này sẽ cho bạn thấy nhịp học theo tuần, thời gian dự định so với thực tế, và các nhận xét có đủ dữ liệu.
        </EmptyState>
        <ScrollSection />
      </div>
    );
  }

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <div>
          <h1>Tiến độ</h1>
          <p className="page-sub">Chỉ hiện nhận xét khi có đủ dữ liệu. Các con số là của riêng bạn, không so với ai khác.</p>
        </div>
      </header>
      <div className="stack">
        <EffortHeatmap />

        {notes.length > 0 && (
          <section className="section" aria-label="Điều đáng chú ý">
            <h2>Điều đáng chú ý</h2>
            <ul className="stack-sm">
              {notes.map((n) => (
                <li key={n.id}>
                  <Notice tone="plain">{n.text}</Notice>
                </li>
              ))}
            </ul>
          </section>
        )}

        {review && reviewText && !reviewed && (
          <section className="section" aria-label="Nhìn lại tuần trước">
            <h2>Nhìn lại tuần trước</h2>
            <Notice tone="plain" title={reviewText.title}>
              {reviewText.body}
            </Notice>
            <div className="cluster">
              <button type="button" className={reviewText.suggestion === 'lower' ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => void applyReview(0.9)}>
                Giảm 10%{reviewText.suggestion === 'lower' ? ' (gợi ý)' : ''}
              </button>
              <button type="button" className={reviewText.suggestion === 'keep' ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => void applyReview(1)}>
                Giữ nguyên{reviewText.suggestion === 'keep' ? ' (gợi ý)' : ''}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void applyReview(1.1)}>Tăng 10%</button>
            </div>
          </section>
        )}

        <section className="section" aria-label="Nhịp học theo tuần">
          <div className="section-head">
            <h2>Nhịp học theo tuần</h2>
            <span className="muted">Mục tiêu {prefs.study_days_target} ngày mỗi tuần</span>
          </div>
          <div className="rhythm">
            {rhythm.map((w) => (
              <div key={w.weekStart} className={w.partial ? 'rh-col is-partial' : 'rh-col'}>
                <b className="num">{w.daysStudied}/{w.target}</b>
                <div className="rh-track" role="img" aria-label={`Tuần ${formatWeekRange(w.weekStart)}: học ${w.daysStudied} trên ${w.target} ngày${w.partial ? ', tuần chưa kết thúc' : ''}`}>
                  <div className="rh-fill" style={{ height: `${w.target > 0 ? Math.min(100, (w.daysStudied / w.target) * 100) : 0}%` }} />
                </div>
                <span className="num">{w.weekStart.slice(8)}/{w.weekStart.slice(5, 7)}</span>
              </div>
            ))}
          </div>
          <p className="hint">Mỗi cột là một tuần. Một tuần ít ngày không xóa các tuần trước, và ngày nghỉ có chủ đích làm giảm mục tiêu của tuần đó.</p>
        </section>

        <ScrollSection />

        <section className="section" aria-label="Khối lượng việc đang chờ">
          <h2>Khối lượng việc đang chờ</h2>
          {backlog.count === 0 ? (
            <p className="muted">Không có việc nào đang chờ.</p>
          ) : (
            <>
              <p>
                Có <b className="num">{backlog.count}</b> việc đang chờ, ước lượng khoảng <b className="num">{formatDuration(backlog.minutes * 60)}</b>.
              </p>
              <p className="muted">{forecastCopy(backlog.forecast)}</p>
            </>
          )}
        </section>

        <section className="section" aria-label="Kế hoạch so với thực tế">
          <h2>Kế hoạch so với thực tế</h2>
          {y === null ? (
            <p className="muted">Cần ít nhất {MIN_YIELD_SAMPLES} phiên có thời gian dự định trong 14 ngày gần đây để so sánh.</p>
          ) : (
            <p>
              Bạn thường học được khoảng <b className="num">{Math.round(y * 100)}%</b> thời gian dự định của mỗi phiên (lấy trung vị, không bị kéo lệch bởi vài phiên bỏ dở).
              {y < 0.9 ? ' Lịch tuần sau sẽ tự tính thêm cho khoảng chênh này.' : ' Kế hoạch của bạn đang khá sát thực tế.'}
            </p>
          )}
        </section>

        <section className="section" aria-label="Ước lượng thời gian cho việc">
          <h2>Ước lượng thời gian cho việc</h2>
          {bias === null ? (
            <p className="muted">Cần ít nhất {MIN_BIAS_SAMPLES} việc đã xong có ước lượng và có phiên học gắn với việc để so sánh.</p>
          ) : (
            <p>
              Các việc đã xong thường mất khoảng <b className="num">{bias.ratio.toLocaleString('vi-VN')} lần</b> so với ước lượng ban đầu (từ {bias.samples} việc). Khi xếp việc vừa khít số phút, web đã tính thêm phần chênh này.
            </p>
          )}
        </section>

        <section className="section" aria-label="Kết quả các phiên">
          <h2>Kết quả các phiên</h2>
          {counts.rated === 0 ? (
            <p className="muted">Khi kết thúc phiên, hãy chọn Xong, Một phần hoặc Lan man. Tự ghi nhận như vậy giúp bạn thấy rõ nhịp học thật của mình.</p>
          ) : (
            <div className="stat-row">
              {(['done', 'partial', 'wandering'] as const).map((k) => (
                <div key={k} className="stat">
                  <b>{counts[k]}</b>
                  <span>{OUTCOME_LABEL[k]}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="section" aria-label="Khung giờ học">
          <h2>Khung giờ học</h2>
          {!parts.reliable ? (
            <p className="muted">
              Cần ít nhất {MIN_TOTAL_SESSIONS} phiên đã đánh giá trong 4 tuần, mỗi buổi có từ {MIN_PART_SESSIONS} phiên, mới so sánh được buổi nào hợp với bạn. Hiện có {counts.rated} phiên đã đánh giá.
            </p>
          ) : (
            <ul className="rows">
              {parts.parts.map((p) => (
                <li key={p.part} className="row">
                  <span className="row-main"><b>{partLabel(p.part)}</b></span>
                  <span className="muted num">{p.sessions} phiên, {Math.round(p.doneRate * 100)}% xong</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="section" aria-label="Phiên gần đây">
          <h2>Phiên gần đây</h2>
          <ul className="rows">
            {recent.map((e) => (
              <li key={e.id} className="row">
                <div className="row-main">
                  <div className="row-title">{areaById.get(e.area_id)?.name ?? 'Không rõ'}</div>
                  <div className="row-meta">
                    <span>{formatDueLabel(toISODate(new Date(e.started_at)), today)}, {formatTimeOfDay(e.started_at)}</span>
                    <span className="num">{formatDuration(e.duration_seconds)}</span>
                    {e.outcome && <span>{OUTCOME_LABEL[e.outcome]}</span>}
                    {e.distractions > 0 && <span className="num">lạc {e.distractions} lần</span>}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={async () => {
                    const { id: _id, ...copy } = e;
                    void _id;
                    if (await removeEntry(e.id)) toast.undo('Đã xóa phiên học.', () => void addEntry(copy));
                  }}
                >
                  Xóa
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
