import { useMemo, useState } from 'react';
import { useData } from '../../data/DataProvider';
import { addDays, formatWeekRange } from '../../lib/dates';
import { formatDuration } from '../../lib/format';
import { buildHeat, heatLevel } from '../../lib/heat';

const DOW = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const DOW_LONG = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const WEEKS_BACK = 6; // dữ liệu phiên học được tải khoảng 8 tuần gần nhất

/** Biểu đồ nhiệt trong tuần: giờ nào, ngày nào bạn thật sự học. Chỉ để nhìn lại nhịp của mình, không chấm điểm. */
export function EffortHeatmap() {
  const { entries, weekStart, today, prefs, restDays } = useData();
  const [offset, setOffset] = useState(0); // 0 là tuần này, âm là các tuần trước
  const ws = addDays(weekStart, offset * 7);
  const range = { from: Math.floor(prefs.wake_min / 60), to: Math.ceil(prefs.bed_min / 60) - 1 };
  const heat = useMemo(() => buildHeat(entries, ws, range), [entries, ws, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const prev = useMemo(() => buildHeat(entries, addDays(ws, -7)), [entries, ws]);
  const hasPrev = offset > -WEEKS_BACK;
  const countable = heat.days.filter((d) => d <= today && !restDays.has(d)).length;

  let summary: string;
  if (heat.total === 0) {
    summary = offset === 0 ? 'Tuần này chưa có phiên học nào. Một phiên 25 phút là đủ để bắt đầu.' : 'Tuần này không có phiên học nào.';
  } else {
    const parts = [`Bạn học ${heat.activeDays}${countable > 0 ? `/${countable}` : ''} ngày, tổng ${formatDuration(heat.total * 60)}.`];
    if (heat.bestWindow) parts.push(`Giờ học nhiều nhất: ${heat.bestWindow.from}:00 đến ${heat.bestWindow.to}:00.`);
    if (hasPrev && prev.total > 0) {
      const delta = heat.total - prev.total;
      parts.push(delta === 0 ? 'Bằng tuần trước.' : `${delta > 0 ? 'Nhiều hơn' : 'Ít hơn'} tuần trước ${formatDuration(Math.abs(delta) * 60)}.`);
    }
    summary = parts.join(' ');
  }

  return (
    <section className="section" aria-label="Biểu đồ nhiệt trong tuần">
      <div className="section-head">
        <h2>Nhiệt độ nỗ lực trong tuần</h2>
        <div className="cluster">
          <button type="button" className="btn btn-quiet btn-sm" aria-label="Tuần trước" disabled={!hasPrev} onClick={() => setOffset((o) => o - 1)}>
            ‹
          </button>
          <span className="num">{formatWeekRange(ws)}</span>
          <button type="button" className="btn btn-quiet btn-sm" aria-label="Tuần sau" disabled={offset >= 0} onClick={() => setOffset((o) => o + 1)}>
            ›
          </button>
        </div>
      </div>
      <p className="heat-summary">{summary}</p>
      <div className="heat-scroll">
        <table className="heat">
          <caption className="sr-only">Số phút học thật theo từng giờ và từng ngày trong tuần {formatWeekRange(ws)}</caption>
          <thead>
            <tr>
              <td />
              {heat.days.map((d, i) => (
                <th key={d} scope="col" className={d === today ? 'is-today' : undefined}>
                  {DOW[i]}
                  <span className="num">{d.slice(8)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {heat.hours.map((h, r) => (
              <tr key={h}>
                <th scope="row" className="num">
                  {String(h).padStart(2, '0')}
                </th>
                {heat.days.map((d, c) => {
                  const m = heat.cells[c][r];
                  return (
                    <td
                      key={d}
                      className={`heat-cell lv${heatLevel(m)}${d > today ? ' is-future' : ''}${restDays.has(d) ? ' is-rest' : ''}`}
                      title={`${DOW_LONG[c]} ${d.slice(8)}/${d.slice(5, 7)}, ${h}:00: ${m} phút`}
                      aria-label={`${DOW_LONG[c]} ${d.slice(8)}/${d.slice(5, 7)}, ${h}:00: ${m} phút`}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Tổng</th>
              {heat.dayTotals.map((m, i) => (
                <td key={heat.days[i]} className="num">
                  {m > 0 ? formatDuration(m * 60) : '–'}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="heat-legend" aria-hidden="true">
        <span>Ít</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <i key={l} className={`heat-cell lv${l}`} />
        ))}
        <span>Nhiều</span>
      </div>
      <p className="hint">Mỗi ô là số phút bạn thật sự học trong giờ đó, đã trừ thời gian rời tab. Ô sọc là ngày nghỉ.</p>
    </section>
  );
}
