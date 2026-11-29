import { Link } from 'react-router-dom';
import { Meter, Notice } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { compareGroups, deviceMinutes, dndGroups, driftInsights, phoneGroups, rangeDrift, riskWindow, urgeStats } from '../../engine/drift';
import type { SessionGroup } from '../../engine/drift';
import { PHONE_LABEL, RISK_COPY, SOURCE_LABEL, URGE_LABEL, insightCopy } from '../../engine/scrollcopy';
import { formatStreak, streakView } from '../../engine/streak';
import { fmtMin } from '../../engine/time';
import { addDays, parseISODate } from '../../lib/dates';
import { formatMinutes } from '../../lib/format';
import type { DriftSource, UrgeOutcome } from '../../types';
import { ExperimentCard } from '../environment/ExperimentCard';

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const DND_LABEL: Record<'dnd' | 'no_dnd', string> = { dnd: 'Có bật Không làm phiền', no_dnd: 'Không bật' };

function GroupTable<K extends string>({ title, groups, label }: { title: string; groups: SessionGroup<K>[]; label: (k: K) => string }) {
  const v = compareGroups(groups);
  return (
    <div className="stack-sm">
      <h3>{title}</h3>
      <div className="cmp" role="table" aria-label={title}>
        <div className="cmp-row cmp-head" role="row">
          <span role="columnheader">Cách đặt</span>
          <span role="columnheader">Phiên</span>
          <span role="columnheader">Lạc mỗi giờ</span>
          <span role="columnheader">Xong</span>
        </div>
        {groups.map((g) => (
          <div key={g.key} className="cmp-row" role="row">
            <span role="cell">{label(g.key)}</span>
            <b role="cell">{g.sessions}</b>
            <b role="cell">{g.wanderPerHour.toFixed(1).replace('.', ',')}</b>
            <b role="cell">{g.doneRate === null ? '–' : `${Math.round(g.doneRate * 100)}%`}</b>
          </div>
        ))}
      </div>
      <p className="hint">
        {v.reliable
          ? 'Đây là dấu hiệu từ số liệu của bạn, chưa phải bằng chứng. Nhiều yếu tố khác cũng đổi giữa các phiên.'
          : `Cần thêm khoảng ${v.missing} phiên (từ 10 phút trở lên) để hai nhóm đủ so sánh.`}
      </p>
    </div>
  );
}

/** Phần "Lướt và tập trung" của trang Tiến độ. Mọi số đều từ những gì người dùng tự ghi. */
export function ScrollSection() {
  const { today, driftLogs, driftDays, urges, entries, experiments, prefs } = useData();
  const streak = streakView(prefs, Date.now());
  const week = rangeDrift(addDays(today, -6), 7, driftLogs);
  const insights = driftInsights(driftLogs, urges, today);
  const risk = riskWindow(driftLogs, urges, today);
  const gate = urgeStats(urges, addDays(today, -27), 28);
  const phone = phoneGroups(entries);
  const dnd = dndGroups(entries);
  const running = experiments.filter((e) => e.status === 'running');
  const hasData = driftLogs.length > 0 || urges.length > 0 || driftDays.length > 0;
  const dev = week.days.map((d) => deviceMinutes(d.day, driftDays)).filter((x): x is number => x !== null);
  const max = Math.max(60, ...week.days.map((d) => d.total));
  const sources = (Object.entries(week.bySource) as [DriftSource, number][]).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const outcomes = (Object.entries(gate.byOutcome) as [UrgeOutcome, number][]).filter(([, n]) => n > 0);

  return (
    <section className="section" aria-labelledby="scroll-title">
      <div className="section-head">
        <h2 id="scroll-title">Lướt và tập trung</h2>
        <Link to="/environment" className="muted">Dọn môi trường</Link>
      </div>

      {streak.state === 'running' && (
        <p>
          Chuỗi không lướt: <b>{formatStreak(streak.seconds)}</b>. Kỷ lục {formatStreak(streak.best)}, tổng cộng {formatStreak(streak.total)} không lướt.
        </p>
      )}

      {!hasData && (
        <p className="hint">
          Chưa có số liệu. Mỗi khi vừa lướt xong, ghi một lần ở trang Hôm nay. Mỗi khi muốn lướt, thử bấm Khoan đã. Sau vài ngày, phần này sẽ cho bạn thấy giờ nào, vì sao, và có đáng không.
        </p>
      )}

      {hasData && (
        <>
          <p>
            {week.count === 0
              ? 'Chưa có lần lướt nào được ghi trong 7 ngày qua.'
              : `7 ngày qua: ${formatMinutes(week.total)} lướt đã ghi (${formatMinutes(week.unplanned)} không hẹn trước), ${week.count} lần.`}
          </p>
          <div className="dr-week" role="list" aria-label="Phút lướt mỗi ngày trong 7 ngày qua">
            {week.days.map((d) => {
              const dt = parseISODate(d.day);
              return (
                <div
                  key={d.day}
                  className="dr-col"
                  role="listitem"
                  aria-label={`${WEEKDAY[dt.getDay()]} ${d.day.slice(8)}/${d.day.slice(5, 7)}: ${d.total} phút, trong đó ${d.unplanned} phút không hẹn trước`}
                >
                  <b aria-hidden="true">{d.total}</b>
                  <div className="dr-track" aria-hidden="true">
                    <div className="dr-unplanned" style={{ height: `${(d.unplanned / max) * 100}%` }} />
                    <div className="dr-planned" style={{ height: `${(d.planned / max) * 100}%` }} />
                  </div>
                  <span aria-hidden="true">{WEEKDAY[dt.getDay()]}</span>
                </div>
              );
            })}
          </div>
          <p className="hint">Cột đậm là phần không hẹn trước, cột nhạt là phần đã hẹn. Đơn vị: phút.</p>

          {sources.length > 0 && (
            <div className="stack-sm">
              {sources.map(([s, m]) => (
                <Meter key={s} label={SOURCE_LABEL[s]} value={m} max={week.total} valueText={formatMinutes(m)} />
              ))}
            </div>
          )}

          {dev.length > 0 && (
            <p className="muted">
              Điện thoại báo (đã nhập {dev.length} ngày trong tuần): trung bình {formatMinutes(Math.round(dev.reduce((a, b) => a + b, 0) / dev.length))} mỗi ngày.
            </p>
          )}

          <div className="stack-sm">
            <h3>Nhận xét từ số liệu của bạn</h3>
            {insights.length > 0 ? (
              <ul className="stack-sm">
                {insights.map((i) => (
                  <li key={i.kind}>{insightCopy(i)}</li>
                ))}
              </ul>
            ) : (
              <p className="hint">Chưa đủ số liệu để nhận xét. Cần ghi thêm vài ngày, web sẽ không đoán khi chưa đủ.</p>
            )}
            {risk && (
              <Notice title={RISK_COPY.title}>
                {RISK_COPY.body(Math.round(risk.share * 100), fmtMin(risk.startMin), fmtMin((risk.startMin + risk.lenMin) % 1440))}
              </Notice>
            )}
          </div>

          {gate.total > 0 && (
            <div className="stack-sm">
              <h3>Khoan đã, 28 ngày qua</h3>
              <p>
                {gate.total} lần bấm: {outcomes.map(([k, n]) => `${URGE_LABEL[k].toLowerCase()} ${n}`).join(', ')}.
              </p>
            </div>
          )}
        </>
      )}

      <div className="stack-sm">
        {phone.length === 0 ? (
          <p className="hint">Chưa có phiên nào ghi vị trí điện thoại. Chọn ở màn hình Focus trước khi bắt đầu, đủ phiên thì web so sánh giúp bạn.</p>
        ) : (
          <GroupTable title="Điện thoại đặt ở đâu khi học" groups={phone} label={(k) => PHONE_LABEL[k]} />
        )}
        {dnd.length > 1 && <GroupTable title="Có bật Không làm phiền hay không" groups={dnd} label={(k) => DND_LABEL[k]} />}
      </div>

      {running.length > 0 && (
        <div className="stack-sm">
          <h3>Thử nghiệm đang chạy</h3>
          {running.map((e) => (
            <ExperimentCard key={e.id} exp={e} />
          ))}
        </div>
      )}
    </section>
  );
}
