import { useState, type FormEvent } from 'react';
import { Dialog } from '../../components/Dialog';
import { IconAlert } from '../../components/icons';
import { useData } from '../../data/DataProvider';
import { dueFromParts, partsFromDue } from '../../lib/countdown';
import { toISODate } from '../../lib/dates';
import type { Countdown } from '../../types';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Có giá trị thì sửa mốc đó; null thì thêm mốc mới. */
  editing: Countdown | null;
}

export function CountdownDialog({ open, onClose, editing }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={editing ? 'Sửa mốc đếm ngược' : 'Thêm mốc đếm ngược'}>
      <CountdownForm key={editing?.id ?? 'new'} editing={editing} onClose={onClose} />
    </Dialog>
  );
}

function CountdownForm({ editing, onClose }: { editing: Countdown | null; onClose: () => void }) {
  const { allAreas, createCountdown, editCountdown, removeCountdown } = useData();
  const initial = editing ? partsFromDue(editing.due_at) : { date: '', time: '23:59' };
  const [title, setTitle] = useState(editing?.title ?? '');
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [areaId, setAreaId] = useState(editing?.area_id ?? '');
  const [note, setNote] = useState(editing?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Lĩnh vực đã lưu trữ chỉ hiện nếu mốc này đang gắn với nó.
  const options = allAreas.filter((a) => !a.archived || a.id === editing?.area_id);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const trimmed = title.trim();
    if (!trimmed) return setError('Hãy nhập tên mục tiêu.');
    const due = dueFromParts(date, time);
    if (!due) return setError('Hãy chọn ngày và giờ hợp lệ.');
    if (!editing && Date.parse(due) <= Date.now()) return setError('Hãy chọn một thời điểm ở phía trước.');
    setError(null);
    setBusy(true);
    const input = { title: trimmed, due_at: due, area_id: areaId || null, note: note.trim() || null };
    const row = editing ? await editCountdown(editing.id, input) : await createCountdown(input);
    setBusy(false);
    if (row) onClose();
  }

  async function onDelete() {
    if (!editing || busy) return;
    if (!window.confirm(`Xóa mốc "${editing.title}"?`)) return;
    setBusy(true);
    const ok = await removeCountdown(editing.id);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="field">
        <label className="label" htmlFor="cd-title">
          Mục tiêu lớn
        </label>
        <input
          id="cd-title"
          className="input"
          value={title}
          maxLength={120}
          placeholder="Ví dụ: Kỳ thi học sinh giỏi Toán"
          data-autofocus
          aria-invalid={error !== null}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label" htmlFor="cd-date">
            Ngày hạn
          </label>
          <input
            id="cd-date"
            className="input"
            type="date"
            value={date}
            min={editing ? undefined : toISODate(new Date())}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="cd-time">
            Giờ
          </label>
          <input id="cd-time" className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </div>
      <p className="hint">Để 23:59 nếu hạn tính hết cả ngày.</p>
      <div className="field">
        <label className="label" htmlFor="cd-area">
          Lĩnh vực (không bắt buộc)
        </label>
        <select id="cd-area" className="select" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
          <option value="">Không gắn lĩnh vực</option>
          {options.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="cd-note">
          Ghi chú (không bắt buộc)
        </label>
        <textarea id="cd-note" className="textarea" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && (
        <p className="field-error" role="alert">
          <IconAlert size={16} />
          {error}
        </p>
      )}
      <div className="form-actions">
        {editing && (
          <button type="button" className="btn btn-quiet" style={{ marginRight: 'auto' }} onClick={() => void onDelete()} disabled={busy}>
            Xóa
          </button>
        )}
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Hủy
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Đang lưu…' : editing ? 'Lưu' : 'Thêm mốc'}
        </button>
      </div>
    </form>
  );
}
