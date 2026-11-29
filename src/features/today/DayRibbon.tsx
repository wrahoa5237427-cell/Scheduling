import type { CSSProperties } from 'react';
import { IconCheck } from '../../components/icons';
import type { BlockState } from '../../engine/blocks';
import { layoutColumns, viewRange } from '../../engine/layout';
import { clamp, fmtMin } from '../../engine/time';
import { blocksForDate, leadTime } from '../../engine/windows';
import { colorVars } from '../../lib/areas';
import type { Area, FixedBlock, PlanBlock, Prefs } from '../../types';

interface Props {
  day: string;
  fixed: FixedBlock[];
  plan: PlanBlock[];
  states: Map<string, BlockState>;
  areaById: Map<string, Area>;
  prefs: Prefs;
  nowMin: number | null;
}

interface Seg {
  key: string;
  kind: 'fixed' | 'study';
  start: number;
  end: number;
  label: string;
  area?: Area;
  state?: BlockState;
}

/**
 * Dải ngày: cả ngày thật vẽ thành một thanh ngang. Việc cố định màu xám, thời gian chuẩn bị nhạt hơn,
 * khối học theo màu lĩnh vực (đã học thì đặc màu có dấu tích), vạch "bây giờ" kèm nhãn giờ. Khối chồng nhau
 * được chia làn để không đè lên nhau, và khoảng giờ tự mở rộng nếu có khối nằm ngoài giờ thường.
 * Danh sách chữ cho trình đọc màn hình nằm ngay bên dưới.
 */
export function DayRibbon({ day, fixed, plan, states, areaById, prefs, nowMin }: Props) {
  const fixedToday = blocksForDate(fixed, day);
  const planToday = plan.filter((b) => b.day === day && states.get(b.id) !== 'skipped');
  const { lo, hi } = viewRange(prefs, [
    ...fixedToday.map((b) => ({ start: b.start_min, end: b.end_min })),
    ...planToday.map((b) => ({ start: b.start_min, end: b.end_min })),
  ]);
  const span = hi - lo;
  const pos = (m: number) => ((clamp(m, lo, hi) - lo) / span) * 100;

  const segs: Seg[] = [
    ...fixedToday.map((b): Seg => ({ key: `f${b.id}`, kind: 'fixed', start: b.start_min, end: b.end_min, label: b.title.trim() || 'Việc cố định' })),
    ...planToday.map((b): Seg => {
      const area = areaById.get(b.area_id);
      return { key: `p${b.id}`, kind: 'study', start: b.start_min, end: b.end_min, label: b.title?.trim() || area?.name || 'Học', area, state: states.get(b.id) };
    }),
  ];
  const placed = layoutColumns(segs, (s) => ({ start: s.start, end: s.end }));
  const leads = fixedToday
    .filter((b) => leadTime(b.kind, prefs) > 0)
    .map((b) => ({ key: `l${b.id}`, start: b.start_min - leadTime(b.kind, prefs), end: b.start_min }));

  const hours: number[] = [];
  for (let m = lo + 60; m < hi; m += 60) hours.push(m);
  const ticks = hours.filter((m) => m % 180 === 0 && pos(m) > 4 && pos(m) < 96);
  const legend = [...new Map(planToday.map((b) => [b.area_id, areaById.get(b.area_id)] as const)).values()].filter((a): a is Area => a !== undefined);
  const summary = segs.map((s) => `${s.label} ${fmtMin(s.start)} đến ${fmtMin(s.end)}${s.state === 'done' ? ', đã học' : ''}`);
  const nowVisible = nowMin !== null && nowMin >= lo && nowMin <= hi;

  return (
    <div className="ribbon-wrap">
      <div className="ribbon" role="img" aria-label={`Dải thời gian trong ngày, từ ${fmtMin(lo)} đến ${fmtMin(hi)}`}>
        {hours.map((m) => (
          <span key={m} className={m % 180 === 0 ? 'rb-grid is-major' : 'rb-grid'} style={{ left: `${pos(m)}%` }} />
        ))}
        {leads.map((l) => (
          <div key={l.key} className="rb rb-lead" style={{ left: `${pos(l.start)}%`, width: `${pos(l.end) - pos(l.start)}%` }} title="Chuẩn bị và đi lại" />
        ))}
        {placed.map(({ item: s, col, cols }) => {
          const width = pos(s.end) - pos(s.start);
          const style = {
            ...(s.area ? colorVars(s.area.color) : {}),
            left: `${pos(s.start)}%`,
            width: `${width}%`,
            top: `calc(var(--rb-pad) + ${col} * var(--rb-inner) / ${cols})`,
            height: `calc(var(--rb-inner) / ${cols} - ${cols > 1 ? 2 : 0}px)`,
          } as CSSProperties;
          const cls = ['rb', s.kind === 'fixed' ? 'rb-fixed' : 'rb-study', s.state === 'done' ? 'rb-done' : '', s.state === 'past' ? 'rb-past' : '', s.state === 'now' ? 'is-current' : ''].filter(Boolean).join(' ');
          return (
            <div key={s.key} className={cls} style={style} title={`${s.label} ${fmtMin(s.start)} - ${fmtMin(s.end)}`}>
              {s.state === 'done' && <IconCheck size={14} />}
              {width > 8 && cols === 1 ? <span className="rb-text">{s.label}</span> : null}
            </div>
          );
        })}
        {nowVisible && (
          <>
            <div className="rb-needle" style={{ left: `${pos(nowMin as number)}%` }} />
            <span className="rb-needle-label num" style={{ left: `${clamp(pos(nowMin as number), 5, 95)}%` }}>
              {fmtMin(nowMin as number)}
            </span>
          </>
        )}
      </div>
      <div className="ribbon-axis" aria-hidden="true">
        {ticks.map((m) => (
          <span key={m} className="tick" style={{ left: `${pos(m)}%` }}>
            {fmtMin(m)}
          </span>
        ))}
      </div>
      {(legend.length > 0 || leads.length > 0) && (
        <ul className="legend" aria-hidden="true">
          {legend.map((a) => (
            <li key={a.id} style={colorVars(a.color) as CSSProperties}>
              <span className="dot" />
              {a.name}
            </li>
          ))}
          {leads.length > 0 && (
            <li>
              <span className="dot dot-lead" />
              Chuẩn bị, đi lại
            </li>
          )}
        </ul>
      )}
      {summary.length > 0 && (
        <ul className="sr-only">
          {summary.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
