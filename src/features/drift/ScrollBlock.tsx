import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Meter } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { dayDrift, leisureBudget } from '../../engine/drift';
import { SOURCE_LABEL } from '../../engine/scrollcopy';
import { fmtMin } from '../../engine/time';
import { formatMinutes } from '../../lib/format';
import { DriftLogForm } from './DriftLogForm';

/** Khối "Lướt hôm nay" ở cột phải trang Hôm nay: quỹ lướt, ghi nhanh, vài lần gần nhất. */
export function ScrollBlock() {
  const { driftLogs, prefs, today, removeDrift, addDrift } = useData();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const budget = leisureBudget(prefs.leisure_cap_min, today, driftLogs);
  const day = dayDrift(today, driftLogs);
  const recent = driftLogs.filter((l) => l.day === today).slice(0, 3);

  const foot =
    budget.state === 'over'
      ? 'Đã quá quỹ lướt hôm nay. Đây chỉ là nhắc nhẹ, không khóa gì cả.'
      : budget.state === 'near'
        ? `Còn ${formatMinutes(budget.remaining)} là hết quỹ lướt hôm nay.`
        : undefined;

  return (
    <div className="side-block">
      <div className="section-head">
        <h2>Lướt hôm nay</h2>
        <Link to="/progress" className="muted">Xem tuần</Link>
      </div>
        {budget.state !== 'off' ? (
          <Meter
            label="Quỹ lướt"
            value={budget.used}
            max={budget.cap}
            valueText={`${formatMinutes(budget.used)} / ${formatMinutes(budget.cap)}`}
            foot={foot}
          />
        ) : (
          <p className="hint">Hôm nay bạn ghi {formatMinutes(day.total)} lướt.</p>
        )}
        {day.count === 0 && (
          <p className="hint">Ghi lại mỗi lần lướt để thấy thời gian đi đâu. Không ai chấm điểm.</p>
        )}
        {recent.length > 0 && (
          <ul className="drift-list" aria-label="Các lần lướt hôm nay">
            {recent.map((l) => (
              <li key={l.id}>
                <span>
                  {fmtMin(l.at_min)} · {SOURCE_LABEL[l.source]} · {formatMinutes(l.minutes)}
                </span>
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={async () => {
                    const { id: _id, ...copy } = l;
                    if (await removeDrift(l.id)) toast.undo('Đã xóa một lần lướt.', () => void addDrift(copy));
                  }}
                >
                  Xóa
                </button>
              </li>
            ))}
          </ul>
        )}
        {open ? (
          <DriftLogForm onSaved={() => setOpen(false)} />
        ) : (
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
            Ghi một lần lướt
          </button>
        )}
    </div>
  );
}
