import { useMemo } from 'react';
import { AreaTag } from '../../components/ui';
import type { BlockState } from '../../engine/blocks';
import { buildItinerary } from '../../engine/itinerary';
import { fmtMin } from '../../engine/time';
import { formatMinutes } from '../../lib/format';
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

/** Cả ngày xếp theo giờ: học, ăn, nghỉ, đi lại và các khoảng trống. Giờ nào thật sự được tính là giờ học thì hiện rõ. */
export function DayItinerary({ day, fixed, plan, states, areaById, prefs, nowMin }: Props) {
  const it = useMemo(
    () => buildItinerary({ day, fixed, plan, states, prefs, nowMin, areaName: (id) => areaById.get(id)?.name ?? 'Học' }),
    [day, fixed, plan, states, prefs, nowMin, areaById],
  );
  if (it.items.length === 0) return null;
  return (
    <section className="section" aria-label="Lịch trình hôm nay">
      <div className="section-head">
        <h2>Lịch trình hôm nay</h2>
        <span className="muted num">Học {formatMinutes(it.studyMin)}</span>
      </div>
      <ol className="itin">
        {it.items.map((x) => {
          const area = x.area_id ? areaById.get(x.area_id) : undefined;
          return (
            <li key={x.key} className={`itin-row itin-${x.kind} is-${x.state}`} aria-current={x.state === 'now' ? 'time' : undefined}>
              <span className="itin-time num">{fmtMin(x.start)}</span>
              <div className="itin-body">
                <div className="itin-label">{x.label}</div>
                <div className="itin-sub muted">
                  {fmtMin(x.start)}–{fmtMin(x.end)} · {formatMinutes(x.end - x.start)}
                  {x.state === 'done' ? ' · Đã học' : ''}
                </div>
              </div>
              {area && <AreaTag area={area} />}
            </li>
          );
        })}
      </ol>
      <p className="hint">Giờ ăn, nghỉ và đi lại không được tính là giờ học. Bạn chỉnh ở Cài đặt, mục Giờ sinh hoạt.</p>
    </section>
  );
}
