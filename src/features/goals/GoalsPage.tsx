import { useMemo, useState } from 'react';
import { EmptyState } from '../../components/EmptyState';
import { IconEdit, IconPlus } from '../../components/icons';
import { Meter, Notice } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { feasibilityCopy } from '../../engine/copy';
import { addDays, formatWeekRange, parseISODate } from '../../lib/dates';
import { formatMinutes, hoursToMinutes, minutesToHours } from '../../lib/format';
import { effectiveTargets, sumByArea } from '../../lib/stats';
import type { Area } from '../../types';
import { usePlanPreview } from '../week/usePlanPreview';
import { AreaDialog } from './AreaDialog';

export function GoalsPage() {
  const { areas, allAreas, goals, weekStart, entries, saveGoals } = useData();
  const toast = useToast();
  const saved = useMemo(() => effectiveTargets(goals, weekStart), [goals, weekStart]);
  const weekSec = useMemo(
    () => sumByArea(entries, parseISODate(weekStart), parseISODate(addDays(weekStart, 7))),
    [entries, weekStart],
  );
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Area | null>(null);
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const hoursText = (a: Area): string => draft[a.id] ?? (saved[a.id] ? String(minutesToHours(saved[a.id])) : '');
  const draftTargets = useMemo(() => {
    const out: Record<string, number> = {};
    for (const a of areas) {
      const raw = draft[a.id];
      const n = raw === undefined ? NaN : Number(raw.replace(',', '.'));
      out[a.id] = raw === undefined ? (saved[a.id] ?? 0) : Number.isFinite(n) && n >= 0 && n <= 168 ? hoursToMinutes(n) : (saved[a.id] ?? 0);
    }
    return out;
  }, [areas, draft, saved]);
  const preview = usePlanPreview(weekStart, draftTargets);
  const copy = feasibilityCopy(preview.feasibility);
  const dirty = Object.keys(draft).length > 0;
  const archived = allAreas.filter((a) => a.archived);

  async function onSave() {
    setBusy(true);
    const ok = await saveGoals(areas.map((a) => ({ area_id: a.id, target_minutes: draftTargets[a.id] ?? 0 })));
    setBusy(false);
    if (ok) {
      setDraft({});
      toast.info('Đã lưu mục tiêu. Mục tiêu được giữ cho các tuần sau cho đến khi bạn đổi.');
    }
  }

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <div>
          <h1>Mục tiêu</h1>
          <p className="page-sub">Tuần {formatWeekRange(weekStart)}. Mục tiêu được giữ cho các tuần sau cho đến khi bạn đổi.</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => { setEditing(null); setDialog(true); }}>
            <IconPlus size={18} />
            Thêm lĩnh vực
          </button>
        </div>
      </header>

      {areas.length === 0 ? (
        <EmptyState title="Chưa có lĩnh vực nào" action={<button type="button" className="btn btn-primary" onClick={() => { setEditing(null); setDialog(true); }}>Thêm lĩnh vực đầu tiên</button>}>
          Lĩnh vực là các việc bạn muốn dành thời gian học, ví dụ Toán hoặc Tiếng Anh. Mỗi lĩnh vực có số giờ mục tiêu mỗi tuần.
        </EmptyState>
      ) : (
        <div className="stack">
          <section className="section" aria-label="Mục tiêu từng lĩnh vực">
            <div>
              {areas.map((a) => {
                const doneMin = Math.round((weekSec[a.id] ?? 0) / 60);
                const target = draftTargets[a.id] ?? 0;
                const isLimit = a.kind === 'limit';
                return (
                  <div key={a.id} className="goal-row">
                    <div className="stack-sm">
                      <Meter
                        label={a.name}
                        area={a}
                        value={doneMin}
                        max={Math.max(target, 1)}
                        valueText={`${formatMinutes(doneMin)} / ${target > 0 ? formatMinutes(target) : 'chưa đặt'}`}
                        foot={isLimit ? 'Giới hạn: chỉ nhắc nhẹ khi vượt, không khóa gì cả.' : 'Số giờ tối thiểu mỗi tuần.'}
                      />
                      <div>
                        <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setEditing(a); setDialog(true); }}>
                          <IconEdit size={16} />
                          Sửa lĩnh vực
                        </button>
                      </div>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor={`goal-${a.id}`}>{isLimit ? 'Giới hạn (giờ/tuần)' : 'Mục tiêu (giờ/tuần)'}</label>
                      <div className="input-unit">
                        <input
                          id={`goal-${a.id}`}
                          className="input"
                          inputMode="decimal"
                          value={hoursText(a)}
                          onChange={(e) => setDraft((d) => ({ ...d, [a.id]: e.target.value }))}
                        />
                        <span>giờ</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="cluster">
              <button type="button" className="btn btn-primary" onClick={() => void onSave()} disabled={busy || !dirty}>
                {busy ? 'Đang lưu…' : 'Lưu mục tiêu'}
              </button>
              {dirty && <button type="button" className="btn btn-quiet" onClick={() => setDraft({})}>Bỏ thay đổi</button>}
            </div>
          </section>

          <section className="section" aria-label="Kiểm tra khả thi">
            <h2>Tuần này có đủ chỗ không?</h2>
            <Notice
              tone={preview.feasibility.status === 'ok' || preview.feasibility.status === 'done' ? 'ok' : preview.feasibility.status === 'empty' ? 'plain' : 'warn'}
              title={copy.title}
            >
              {copy.body}
            </Notice>
            <p className="hint">Kết quả cập nhật ngay khi bạn gõ số giờ, dựa trên lịch cố định, giờ nghỉ và phần dự phòng trong Cài đặt.</p>
          </section>
        </div>
      )}

      {archived.length > 0 && (
        <section className="section" style={{ marginTop: 32 }} aria-label="Lĩnh vực đã lưu trữ">
          <button type="button" className="link-btn" style={{ justifySelf: 'start' }} onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
            {showArchived ? 'Ẩn' : 'Hiện'} {archived.length} lĩnh vực đã lưu trữ
          </button>
          {showArchived && (
            <ul className="rows">
              {archived.map((a) => (
                <li key={a.id} className="row">
                  <span className="row-main">{a.name}</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditing(a); setDialog(true); }}>Khôi phục</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <AreaDialog key={editing?.id ?? 'new'} open={dialog} area={editing} onClose={() => { setDialog(false); setEditing(null); }} />
    </div>
  );
}
