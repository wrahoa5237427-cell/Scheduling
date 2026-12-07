import { Fragment } from 'react';
import type { CSSProperties } from 'react';
import { IconCheck, IconLock } from '../../components/icons';
import type { BlockState } from '../../engine/blocks';
import { layoutColumns, viewRange } from '../../engine/layout';
import { routineBlocks } from '../../engine/routine';
import { clamp, fmtMin } from '../../engine/time';
import { blocksForDate, leadTime } from '../../engine/windows';
import { colorVars } from '../../lib/areas';
import { formatMinutes } from '../../lib/format';
import type { Area, FixedBlock, PlanBlock, Prefs } from '../../types';

export const DOW = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const HOUR_PX = 44;

interface Props {
  days: string[];
  fixed: FixedBlock[];
  plan: PlanBlock[];
  states: Map<string, BlockState>;
  areaById: Map<string, Area>;
  prefs: Prefs;
  today: string;
  nowMin: number;
  restDays: ReadonlySet<string>;
  onOpen: (b: PlanBlock) => void;
  onToggleRest: (day: string) => void;
}

function stateText(s: BlockState | undefined): string {
  return s === 'done' ? 'đã học' : s === 'skipped' ? 'đã bỏ qua' : s === 'past' ? 'đã qua, chưa học' : 'chưa học';
}
const dayTotal = (plan: PlanBlock[], day: string, states: Map<string, BlockState>): number =>
  plan.filter((b) => b.day === day && states.get(b.id) !== 'skipped').reduce((s, b) => s + (b.end_min - b.start_min), 0);

function RestButton({ day, today, rest, onToggle }: { day: string; today: string; rest: boolean; onToggle: (d: string) => void }) {
  if (day < today) return rest ? <span className="wk-rest-tag">Nghỉ</span> : null;
  return (
    <button type="button" className="wk-rest" aria-pressed={rest} onClick={() => onToggle(day)}>
      {rest ? 'Đang nghỉ' : 'Nghỉ'}
    </button>
  );
}

export function WeekGrid({ days, fixed, plan, states, areaById, prefs, today, nowMin, restDays, onOpen, onToggleRest }: Props) {
  const spans = [
    ...days.flatMap((d) => blocksForDate(fixed, d).map((b) => ({ start: b.start_min, end: b.end_min }))),
    ...plan.filter((b) => days.includes(b.day)).map((b) => ({ start: b.start_min, end: b.end_min })),
  ];
  const { lo, hi } = viewRange(prefs, spans);
  const hours = (hi - lo) / 60;
  const px = HOUR_PX / 60;
  const top = (m: number) => (clamp(m, lo, hi) - lo) * px;
  const style = { '--wk-h': `${hours * HOUR_PX}px`, '--hour': `${HOUR_PX}px` } as CSSProperties;
  const labels: number[] = [];
  for (let i = 1; i < hours; i++) labels.push(lo + i * 60);

  return (
    <div className="week" style={style} role="group" aria-label="Lịch tuần theo giờ">
      <div className="wk-head" aria-hidden="true" />
      {days.map((d, i) => (
        <div key={d} className={d === today ? 'wk-head is-today' : 'wk-head'}>
          <b>{DOW[i]}</b>
          <span className="num">
            {d.slice(8)}/{d.slice(5, 7)}
          </span>
          <span className="wk-total num">{restDays.has(d) ? 'Nghỉ' : dayTotal(plan, d, states) > 0 ? formatMinutes(dayTotal(plan, d, states)) : ' '}</span>
          <RestButton day={d} today={today} rest={restDays.has(d)} onToggle={onToggleRest} />
        </div>
      ))}
      <div className="wk-axis" aria-hidden="true">
        {labels.map((m) => (
          <span key={m} style={{ top: top(m) }}>
            {fmtMin(m)}
          </span>
        ))}
      </div>
      {days.map((d) => {
        const items = [
          ...blocksForDate(fixed, d).map((b) => ({ kind: 'fixed' as const, id: b.id, start: b.start_min, end: b.end_min, fixed: b })),
          ...plan.filter((b) => b.day === d).map((b) => ({ kind: 'plan' as const, id: b.id, start: b.start_min, end: b.end_min, plan: b })),
        ];
        const placed = layoutColumns(items, (x) => ({ start: x.start, end: x.end }));
        const place = (col: number, cols: number): CSSProperties => ({
          left: `calc(3px + ${col} * (100% - 6px) / ${cols})`,
          width: `calc((100% - 6px) / ${cols} - ${cols > 1 ? 2 : 0}px)`,
        });
        return (
          <div key={d} className={restDays.has(d) ? 'wk-col is-rest' : 'wk-col'}>
            {!restDays.has(d) &&
              routineBlocks(blocksForDate(fixed, d), prefs).map((r) => {
                const h = (clamp(r.end, lo, hi) - clamp(r.start, lo, hi)) * px;
                if (h <= 0) return null;
                return (
                  <div
                    key={`r${r.kind}${r.start}`}
                    className="wk-block wk-life"
                    style={{ top: top(r.start), height: Math.max(6, h), left: 3, right: 3 }}
                    title={`${r.label}, ${fmtMin(r.start)} đến ${fmtMin(r.end)}`}
                  >
                    {h >= 30 && <span>{r.label}</span>}
                  </div>
                );
              })}
            {placed.map(({ item, col, cols }) => {
              if (item.kind === 'fixed') {
                const b = item.fixed;
                const lead = leadTime(b.kind, prefs);
                const h = Math.max(18, (clamp(b.end_min, lo, hi) - clamp(b.start_min, lo, hi)) * px);
                return (
                  <Fragment key={`f${b.id}`}>
                    {lead > 0 && (
                      <div className="wk-block wk-lead" style={{ top: top(b.start_min - lead), height: Math.max(8, (clamp(b.start_min, lo, hi) - clamp(b.start_min - lead, lo, hi)) * px), left: 3, right: 3 }} title="Chuẩn bị và đi lại" />
                    )}
                    <div className="wk-block wk-fixed" style={{ top: top(b.start_min), height: h, ...place(col, cols) }}>
                      <b>{b.title || 'Việc cố định'}</b>
                      {h >= 40 && cols === 1 && (
                        <span className="num">
                          {fmtMin(b.start_min)} đến {fmtMin(b.end_min)}
                        </span>
                      )}
                    </div>
                  </Fragment>
                );
              }
              const b = item.plan;
              const area = areaById.get(b.area_id);
              const st = states.get(b.id);
              const h = Math.max(22, (clamp(b.end_min, lo, hi) - clamp(b.start_min, lo, hi)) * px);
              const cls = ['wk-block', 'wk-study', st === 'done' ? 'is-done' : '', st === 'skipped' ? 'is-skipped' : '', st === 'past' ? 'is-past' : ''].filter(Boolean).join(' ');
              return (
                <button
                  key={`p${b.id}`}
                  type="button"
                  className={cls}
                  style={{ ...(area ? colorVars(area.color) : {}), top: top(b.start_min), height: h, ...place(col, cols) } as CSSProperties}
                  onClick={() => onOpen(b)}
                  aria-label={`${area?.name ?? 'Khối học'}, ${fmtMin(b.start_min)} đến ${fmtMin(b.end_min)}, ${stateText(st)}. Mở để sửa.`}
                >
                  <b>
                    {st === 'done' && <IconCheck size={12} />}
                    {b.locked && st !== 'done' && <IconLock size={12} />} {b.title || area?.name}
                  </b>
                  {h >= 40 && cols === 1 && (
                    <span className="num">
                      {fmtMin(b.start_min)} đến {fmtMin(b.end_min)}
                    </span>
                  )}
                </button>
              );
            })}
            {d === today && nowMin >= lo && nowMin <= hi && <div className="wk-now" style={{ top: top(nowMin) }} />}
          </div>
        );
      })}
    </div>
  );
}

/** Dạng danh sách theo ngày cho màn hình hẹp. */
export function WeekList({ days, fixed, plan, states, areaById, today, restDays, onOpen, onToggleRest }: Omit<Props, 'prefs' | 'nowMin'>) {
  return (
    <div className="wk-list">
      {days.map((d, i) => {
        const fx = blocksForDate(fixed, d).map((b) => ({ kind: 'fixed' as const, start: b.start_min, id: b.id, fixed: b }));
        const st = plan.filter((b) => b.day === d).map((b) => ({ kind: 'plan' as const, start: b.start_min, id: b.id, plan: b }));
        const rows = [...fx, ...st].sort((a, b) => a.start - b.start);
        const total = dayTotal(plan, d, states);
        return (
          <section key={d} className={d === today ? 'wk-day is-today' : 'wk-day'} aria-label={`${DOW[i]} ${d.slice(8)}/${d.slice(5, 7)}`}>
            <h3>
              <span>
                {DOW[i]} <span className="num muted">{d.slice(8)}/{d.slice(5, 7)}</span>
              </span>
              <span className="cluster">
                {total > 0 && <span className="num muted">{formatMinutes(total)}</span>}
                <RestButton day={d} today={today} rest={restDays.has(d)} onToggle={onToggleRest} />
              </span>
            </h3>
            {rows.length === 0 && <p className="muted">{restDays.has(d) ? 'Ngày nghỉ' : 'Chưa có gì'}</p>}
            {rows.map((r) =>
              r.kind === 'fixed' ? (
                <div key={r.id} className="slot-row is-fixed">
                  <span className="num">{fmtMin(r.fixed.start_min)} đến {fmtMin(r.fixed.end_min)}</span>
                  <span>{r.fixed.title || 'Việc cố định'}</span>
                </div>
              ) : (
                <button
                  key={r.id}
                  type="button"
                  className={['slot-row', states.get(r.plan.id) === 'done' ? 'is-done' : '', states.get(r.plan.id) === 'skipped' ? 'is-skipped' : '', states.get(r.plan.id) === 'past' ? 'is-past' : ''].filter(Boolean).join(' ')}
                  style={areaById.get(r.plan.area_id) ? (colorVars((areaById.get(r.plan.area_id) as Area).color) as CSSProperties) : undefined}
                  onClick={() => onOpen(r.plan)}
                >
                  <span className="num">{fmtMin(r.plan.start_min)} đến {fmtMin(r.plan.end_min)}</span>
                  <span>{r.plan.title || areaById.get(r.plan.area_id)?.name || 'Khối học'}</span>
                  <span className="muted">{stateText(states.get(r.plan.id))}</span>
                </button>
              ),
            )}
          </section>
        );
      })}
    </div>
  );
}
