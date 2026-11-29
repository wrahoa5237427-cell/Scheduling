import { useMemo, useState, type CSSProperties } from 'react';
import { EmptyState } from '../../components/EmptyState';
import { IconPlus } from '../../components/icons';
import { AreaTag } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { areaMap, colorVars } from '../../lib/areas';
import { calendarDaysLeft, elapsedFraction, formatRemaining, headline, remaining, studiedSeconds } from '../../lib/countdown';
import { addDays, formatDateLong, formatTimeOfDay, parseISODate, toISODate } from '../../lib/dates';
import { formatDuration } from '../../lib/format';
import { useNow } from '../../lib/useNow';
import type { Area, Countdown, TimeEntry } from '../../types';
import { CountdownDialog } from './CountdownDialog';

function dueLabel(c: Countdown): string {
  return `${formatDateLong(toISODate(new Date(c.due_at)))} · ${formatTimeOfDay(c.due_at)}`;
}

interface CardProps {
  c: Countdown;
  area: Area | undefined;
  now: Date;
  entries: readonly TimeEntry[];
  windowStartMs: number; // đầu khoảng thời gian mà dữ liệu phiên học được tải về
  onEdit: () => void;
  onToggle: () => void; // đánh dấu xong hoặc mở lại
}

function CountdownCard({ c, area, now, entries, windowStartMs, onEdit, onToggle }: CardProps) {
  const nowMs = now.getTime();
  const r = remaining(c.due_at, nowMs);
  const h = headline(calendarDaysLeft(c.due_at, now), r.reached);
  const pct = Math.round(elapsedFraction(c.created_at, c.due_at, nowMs) * 100);
  const barStyle = area ? (colorVars(area.color) as CSSProperties) : undefined;
  const lastHour = r.days === 0 && r.hours === 0;
  const since = Math.max(Date.parse(c.created_at), windowStartMs);
  const clipped = Date.parse(c.created_at) < windowStartMs;
  const studied = c.area_id && !c.done ? studiedSeconds(entries, c.area_id, since) : 0;
  return (
    <li className={`cd-card${h.near && !c.done ? ' is-near' : ''}${c.done ? ' is-done' : ''}`}>
      <div className="cd-main">
        <div className="cd-title">{c.title}</div>
        <div className="row-meta">
          {area && <AreaTag area={area} />}
          <span>{dueLabel(c)}</span>
        </div>
        {c.note && <p className="muted">{c.note}</p>}
        {area && studied >= 60 && (
          <p className="muted">
            {clipped ? 'Trong 8 tuần qua' : 'Từ khi đặt mốc'}, bạn đã học {area.name} được {formatDuration(studied)}.
          </p>
        )}
        {!c.done && (
          <div style={barStyle}>
            <div
              className="meter-bar"
              role="progressbar"
              aria-label={`Quãng đường đã đi tới hạn: ${c.title}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-valuetext={`${pct} phần trăm`}
            >
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </div>
      <div className="cd-count">
        {c.done ? (
          <span className="cd-big">Đã xong</span>
        ) : (
          <>
            <span className="cd-big num">{h.big}</span>
            {h.unit && <span className="cd-unit">{h.unit}</span>}
            {!r.reached && <span className="cd-precise num">còn {formatRemaining(r, lastHour)}</span>}
          </>
        )}
      </div>
      <div className="cluster cd-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onToggle}>
          {c.done ? 'Mở lại' : 'Đánh dấu xong'}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onEdit}>
          Sửa
        </button>
      </div>
    </li>
  );
}

export function CountdownPage() {
  const { countdowns, allAreas, editCountdown, entries, weekStart } = useData();
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const windowStartMs = parseISODate(addDays(weekStart, -49)).getTime();
  const active = useMemo(() => countdowns.filter((c) => !c.done), [countdowns]);
  const closed = useMemo(() => countdowns.filter((c) => c.done), [countdowns]);
  const [dialog, setDialog] = useState<{ open: boolean; editing: Countdown | null }>({ open: false, editing: null });
  const [showClosed, setShowClosed] = useState(false);

  // Có mốc trong vòng 24 giờ thì cập nhật mỗi giây để thấy giờ, phút, giây chạy; còn lại 30 giây một lần.
  const soon = active.some((c) => {
    const ms = Date.parse(c.due_at) - Date.now();
    return ms > 0 && ms < 86_400_000;
  });
  const now = useNow(soon ? 1000 : 30_000);

  const openNew = () => setDialog({ open: true, editing: null });
  const render = (c: Countdown) => (
    <CountdownCard
      key={c.id}
      c={c}
      area={c.area_id ? areaById.get(c.area_id) : undefined}
      now={now}
      entries={entries}
      windowStartMs={windowStartMs}
      onEdit={() => setDialog({ open: true, editing: c })}
      onToggle={() => void editCountdown(c.id, { done: !c.done })}
    />
  );

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <div>
          <h1>Đếm ngược</h1>
          <p className="page-sub">Đặt hạn cho mục tiêu lớn để thấy còn bao nhiêu thời gian cho mình.</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <IconPlus size={18} />
            Thêm mốc
          </button>
        </div>
      </header>

      {active.length === 0 ? (
        <EmptyState
          title="Chưa có mốc nào"
          action={
            <button type="button" className="btn btn-primary" onClick={openNew}>
              Thêm mốc đầu tiên
            </button>
          }
        >
          Thêm một kỳ thi, hạn nộp hay bất kỳ mục tiêu lớn nào có ngày cụ thể. Web sẽ đếm ngược để bạn thấy còn bao nhiêu thời gian.
        </EmptyState>
      ) : (
        <ul className="cd-list">{active.map(render)}</ul>
      )}

      {closed.length > 0 && (
        <section className="section" aria-label="Mốc đã xong">
          <div>
            <button type="button" className="link-btn" aria-expanded={showClosed} onClick={() => setShowClosed((v) => !v)}>
              {showClosed ? 'Ẩn' : 'Hiện'} {closed.length} mốc đã xong
            </button>
          </div>
          {showClosed && <ul className="cd-list">{closed.map(render)}</ul>}
        </section>
      )}

      <CountdownDialog open={dialog.open} editing={dialog.editing} onClose={() => setDialog((d) => ({ ...d, open: false }))} />
    </div>
  );
}
