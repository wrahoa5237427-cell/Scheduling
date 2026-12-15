import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconPhone } from '../../components/icons';
import { useData } from '../../data/DataProvider';
import { evaluateProgram, requiredTasks, taskDoneOn, weekStrip } from '../../engine/detox';
import { LEVEL_NAME, TIERS } from '../../engine/detoxCatalog';
import type { DetoxProgram } from '../../types';
import { LevelStepper } from './LevelStepper';
import { useDetox } from './useDetox';

const INVITE_KEY = 'lichhoc:detox-invite';
const INVITE_HIDE_MS = 14 * 24 * 3600 * 1000;

function inviteHidden(): boolean {
  try {
    const at = Number(localStorage.getItem(INVITE_KEY) ?? 0);
    return Number.isFinite(at) && at > 0 && Date.now() - at < INVITE_HIDE_MS;
  } catch {
    return false;
  }
}

function Invite() {
  const [hidden, setHidden] = useState(inviteHidden);
  if (hidden) return null;
  function later() {
    try {
      localStorage.setItem(INVITE_KEY, String(Date.now()));
    } catch {
      /* bỏ qua */
    }
    setHidden(true);
  }
  return (
    <section className="dtx-today" aria-label="Trại cai nghiện">
      <div className="dtx-today-head">
        <span className="dtx-today-ico" aria-hidden="true"><IconPhone size={20} /></span>
        <div className="dtx-today-title">
          <b>Trại cai nghiện</b>
          <span className="muted">Bớt lướt vô thức bằng từng bước nhỏ. 5 câu hỏi, khoảng 2 phút.</span>
        </div>
      </div>
      <div className="cluster">
        <Link to="/detox" className="btn btn-sm">Bắt đầu</Link>
        <button type="button" className="btn btn-quiet btn-sm" onClick={later}>Để sau</button>
      </div>
    </section>
  );
}

function ProgramCard({ dx, program }: { dx: ReturnType<typeof useDetox>; program: DetoxProgram }) {
  const { driftDays, today } = useData();
  const ev = useMemo(
    () => evaluateProgram({ program, days: dx.days, drift: driftDays, urgeDays: dx.urgeDays, today }),
    [program, dx.days, driftDays, dx.urgeDays, today],
  );
  const strip = useMemo(() => weekStrip(program, dx.days, dx.urgeDays, today), [program, dx.days, dx.urgeDays, today]);
  const ctx = { program, days: dx.days, urgeDays: dx.urgeDays };
  const required = requiredTasks(program.level, program.tier);
  const done = required.filter((t) => taskDoneOn(t, today, ctx)).length;
  const pct = required.length === 0 ? 0 : Math.round((done / required.length) * 100);
  const note = ev.action === 'advance' || ev.action === 'back';
  return (
    <section className="dtx-today" aria-label="Trại cai nghiện hôm nay">
      <div className="dtx-today-head">
        <span className="dtx-today-ico" aria-hidden="true"><IconPhone size={20} /></span>
        <div className="dtx-today-title">
          <b>Trại cai nghiện</b>
          <span className="muted">Cấp {program.level}: {LEVEL_NAME[program.level]}</span>
        </div>
        <Link to="/detox" className="btn btn-quiet btn-sm">Mở</Link>
      </div>
      <LevelStepper level={program.level} max={TIERS[program.tier].maxLevel} />
      <div className="dtx-strip" role="img" aria-label="7 ngày gần nhất">
        {strip.map((s) => (
          <span key={s.day} className="dtx-dot" data-state={s.state}>{s.day.slice(8)}</span>
        ))}
      </div>
      <div className="dtx-bar-row">
        <div className="dtx-bar" role="progressbar" aria-valuemin={0} aria-valuemax={required.length} aria-valuenow={done} aria-label="Việc bắt buộc hôm nay">
          <span style={{ width: `${pct}%` }} />
        </div>
        <span className="hint">{done}/{required.length} hôm nay</span>
      </div>
      <div className="dtx-today-tasks">
        {required.map((t) => (
          <label key={t.id} className="check-line">
            <input
              type="checkbox"
              className="check"
              checked={taskDoneOn(t, today, ctx)}
              disabled={t.auto !== undefined}
              onChange={() => void dx.toggleTask(t.id)}
            />
            <span>{t.title}{t.auto ? <span className="hint"> · tự tính từ Khoan đã</span> : null}</span>
          </label>
        ))}
      </div>
      {note && (
        <Link to="/detox" className="dtx-today-note" data-action={ev.action}>
          {ev.headline}. Xem
        </Link>
      )}
    </section>
  );
}

/** Thẻ Trại cai nghiện ở trang Hôm nay: chưa tham gia thì mời nhẹ, đã tham gia thì tích việc ngay tại đây. */
export function DetoxTodayCard() {
  const dx = useDetox();
  if (dx.status !== 'ready') return null; // đang tải, bảng chưa có hoặc lỗi: không hiện gì, không làm phiền trang chính
  return dx.program ? <ProgramCard dx={dx} program={dx.program} /> : <Invite />;
}
