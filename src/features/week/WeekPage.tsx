import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconChevronLeft, IconChevronRight, IconPlus, IconRefresh } from '../../components/icons';
import { Meter, Notice } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { feasibilityCopy, taskRiskCopy } from '../../engine/copy';
import { blockStates } from '../../engine/blocks';
import { minutesOfDay, spanText } from '../../engine/time';
import { areaMap } from '../../lib/areas';
import { addDays, formatDateLong, formatWeekRange } from '../../lib/dates';
import { formatMinutes } from '../../lib/format';
import { useNow } from '../../lib/useNow';
import type { PlanBlock } from '../../types';
import { BlockDialog } from './BlockDialog';
import { FixedBlocksDialog } from './FixedBlocksDialog';
import { HowWeCount } from './HowWeCount';
import { WeekGrid, WeekList } from './WeekGrid';
import { usePlanPreview } from './usePlanPreview';

export function WeekPage() {
  const data = useData();
  const toast = useToast();
  const { areas, allAreas, plan, fixedBlocks, restDays, prefs, today, weekStart, loadPlanRange, entries } = data;
  const now = useNow(60_000);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [fixedOpen, setFixedOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [editing, setEditing] = useState<PlanBlock | null>(null);

  const ws = addDays(weekStart, offset * 7);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(ws, i)), [ws]);
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const preview = usePlanPreview(ws);
  const { result, feasibility, targets, done } = preview;
  const copy = feasibilityCopy(feasibility);
  const weekHasPlan = plan.some((b) => b.day >= ws && b.day <= days[6]);
  const nowMin = minutesOfDay(now);
  const states = useMemo(() => blockStates(plan, entries, today, nowMin), [plan, entries, today, nowMin]);

  async function toggleRest(day: string) {
    const turningOn = !restDays.has(day);
    if (!(await data.setDayState({ rest: turningOn }, day)) || !turningOn) return;
    const victims = plan.filter((b) => b.day === day && b.source === 'auto' && !b.locked && b.status === 'planned');
    await Promise.all(victims.map((b) => data.removePlanBlock(b.id)));
    toast.undo(victims.length > 0 ? `Đã đặt ngày này là ngày nghỉ và gỡ ${victims.length} khối tự xếp.` : 'Đã đặt ngày này là ngày nghỉ.', async () => {
      await data.setDayState({ rest: false }, day);
      for (const b of victims) {
        await data.addPlanBlock({ day: b.day, start_min: b.start_min, end_min: b.end_min, area_id: b.area_id, task_id: b.task_id, title: b.title, status: b.status, source: b.source, locked: b.locked });
      }
    });
  }

  useEffect(() => {
    if (offset !== 0) void loadPlanRange(ws, addDays(ws, 6));
  }, [offset, ws, loadPlanRange]);

  async function replan() {
    setBusy(true);
    const ok = await data.replacePlan(preview.fromDay, result.blocks);
    setBusy(false);
    if (ok) toast.info(result.blocks.length === 0 ? 'Không có khối nào cần xếp thêm.' : `Đã xếp ${result.blocks.length} khối học.`);
  }

  const targetAreas = areas.filter((a) => a.kind === 'target' && (targets[a.id] ?? 0) > 0);
  const tone = feasibility.status === 'ok' || feasibility.status === 'done' ? 'ok' : feasibility.status === 'empty' ? 'plain' : 'warn';

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Tuần</h1>
          <div className="week-nav" style={{ marginTop: 8 }}>
            <button type="button" className="icon-btn" onClick={() => setOffset((o) => o - 1)} aria-label="Tuần trước">
              <IconChevronLeft />
            </button>
            <span className="range">{formatWeekRange(ws)}</span>
            <button type="button" className="icon-btn" onClick={() => setOffset((o) => o + 1)} aria-label="Tuần sau">
              <IconChevronRight />
            </button>
            {offset !== 0 && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => setOffset(0)}>
                Tuần này
              </button>
            )}
          </div>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setFixedOpen(true)}>
            Lịch cố định
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setEditing(null);
              setBlockOpen(true);
            }}
          >
            <IconPlus size={18} />
            Thêm khối học
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void replan()} disabled={busy || preview.isPast || !preview.canPlan}>
            <IconRefresh size={18} />
            {busy ? 'Đang xếp…' : weekHasPlan ? 'Xếp lại phần còn lại' : 'Xếp lịch tuần'}
          </button>
        </div>
      </header>

      <div className="stack">
        {preview.isPast ? (
          <Notice tone="plain" title="Tuần đã qua">Bạn có thể xem lại các khối đã học, nhưng không xếp lịch cho tuần này nữa.</Notice>
        ) : (
          <section className="section" aria-label="Tuần này có đủ chỗ không">
            <Notice
              tone={tone}
              title={copy.title}
              actions={
                feasibility.status === 'over' || feasibility.status === 'empty' ? (
                  <>
                    <Link to="/goals" className="btn btn-secondary btn-sm">Chỉnh mục tiêu</Link>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFixedOpen(true)}>Xem lịch cố định</button>
                  </>
                ) : undefined
              }
            >
              {copy.body}
              {preview.yieldUsed < 1 ? ` Kế hoạch đã tính theo việc bạn thường học được khoảng ${Math.round(preview.yieldUsed * 100)}% thời gian dự định.` : ''}
              {feasibility.taskRisks.length > 0 && (
                <ul className="risk-list">
                  {feasibility.taskRisks.slice(0, 5).map((r) => (
                    <li key={r.task_id}>{taskRiskCopy(r, r.due ? formatDateLong(r.due) : '')}</li>
                  ))}
                  {feasibility.taskRisks.length > 5 && <li>Và {feasibility.taskRisks.length - 5} việc khác.</li>}
                </ul>
              )}
            </Notice>
            {targetAreas.length > 0 && (
              <div className="stack-sm" style={{ marginTop: 8 }}>
                {targetAreas.map((a) => {
                  const target = targets[a.id] ?? 0;
                  const short = result.shortfall[a.id] ?? 0;
                  const doneMin = done[a.id] ?? 0;
                  const planned = result.planned[a.id] ?? 0;
                  const foot = [planned > 0 && `Đã xếp thêm ${formatMinutes(planned)}`, short > 0 && `Thiếu ${spanText(short)}`]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <Meter
                      key={a.id}
                      label={a.name}
                      area={a}
                      value={Math.min(doneMin, target)}
                      max={target}
                      valueText={`Đã học ${formatMinutes(doneMin)} / ${formatMinutes(target)}`}
                      foot={foot || undefined}
                    />
                  );
                })}
              </div>
            )}
            <HowWeCount prefs={prefs} />
          </section>
        )}

        <WeekGrid
          days={days}
          fixed={fixedBlocks}
          plan={plan}
          areaById={areaById}
          prefs={prefs}
          today={today}
          states={states}
          nowMin={nowMin}
          restDays={restDays}
          onToggleRest={(d) => void toggleRest(d)}
          onOpen={(b) => {
            setEditing(b);
            setBlockOpen(true);
          }}
        />
        <WeekList
          days={days}
          fixed={fixedBlocks}
          plan={plan}
          areaById={areaById}
          states={states}
          today={today}
          restDays={restDays}
          onToggleRest={(d) => void toggleRest(d)}
          onOpen={(b) => {
            setEditing(b);
            setBlockOpen(true);
          }}
        />
      </div>

      <FixedBlocksDialog open={fixedOpen} onClose={() => setFixedOpen(false)} />
      <BlockDialog
        key={editing?.id ?? 'new'}
        open={blockOpen}
        block={editing}
        days={days}
        defaultDay={days.includes(today) ? today : days[0]}
        onClose={() => {
          setBlockOpen(false);
          setEditing(null);
        }}
      />
    </div>
  );
}
