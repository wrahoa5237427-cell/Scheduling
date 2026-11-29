import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AreaDot } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { areaMap } from '../../lib/areas';
import { calendarDaysLeft, headline, remaining } from '../../lib/countdown';
import { useNow } from '../../lib/useNow';

/** Vài mốc gần nhất, hiện ở trang Hôm nay. Chưa có mốc nào thì không hiện gì. */
export function CountdownStrip() {
  const { countdowns, allAreas } = useData();
  const now = useNow();
  const areaById = useMemo(() => areaMap(allAreas), [allAreas]);
  const next = useMemo(() => countdowns.filter((c) => !c.done).slice(0, 3), [countdowns]);
  if (next.length === 0) return null;
  return (
    <section className="section" aria-label="Đếm ngược">
      <div className="section-head">
        <h2>Đếm ngược</h2>
        <Link to="/countdown" className="link-btn">
          Xem tất cả
        </Link>
      </div>
      <ul className="rows">
        {next.map((c) => {
          const r = remaining(c.due_at, now.getTime());
          const h = headline(calendarDaysLeft(c.due_at, now), r.reached);
          const area = c.area_id ? areaById.get(c.area_id) : undefined;
          return (
            <li key={c.id} className="row">
              <div className="row-main">
                <div className="row-title">
                  {area && <AreaDot area={area} />} {c.title}
                </div>
              </div>
              <span className="cd-chip">{h.unit ? `${h.big} ${h.unit}` : h.big}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
