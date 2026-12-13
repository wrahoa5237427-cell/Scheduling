import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from '../../components/Dialog';
import { IconAlert } from '../../components/icons';
import { Notice, Segmented } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { findConflicts } from '../../engine/fixed';
import { fmtMin, parseHHMM } from '../../engine/time';
import type { PlanBlock, PlanStatus } from '../../types';
import { DOW } from './WeekGrid';

interface Props {
  open: boolean;
  block: PlanBlock | null; // null = thêm mới
  days: string[];
  defaultDay: string;
  onClose: () => void;
}

export function BlockDialog({ open, block, days, defaultDay, onClose }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={block ? 'Sửa khối học' : 'Thêm khối học'}>
      <BlockForm block={block} days={days} defaultDay={defaultDay} onClose={onClose} />
    </Dialog>
  );
}

const STATUS: { value: PlanStatus; label: string }[] = [
  { value: 'planned', label: 'Chưa làm' },
  { value: 'done', label: 'Đã xong' },
  { value: 'skipped', label: 'Bỏ qua' },
];

function BlockForm({ block, days, defaultDay, onClose }: Omit<Props, 'open'>) {
  const { areas, allAreas, prefs, addPlanBlock, editPlanBlock, removePlanBlock, fixedBlocks, plan } = useData();
  const toast = useToast();
  const [day, setDay] = useState(block?.day ?? defaultDay);
  const [areaId, setAreaId] = useState(block?.area_id ?? areas[0]?.id ?? '');
  const [start, setStart] = useState(fmtMin(block?.start_min ?? Math.max(prefs.wake_min, 480)));
  const [end, setEnd] = useState(fmtMin(block?.end_min ?? Math.max(prefs.wake_min, 480) + prefs.focus_min));
  const [title, setTitle] = useState(block?.title ?? '');
  const [status, setStatus] = useState<PlanStatus>(block?.status ?? 'planned');
  const [locked, setLocked] = useState(true); // khối do người dùng tự thêm hoặc tự sửa thì mặc định giữ nguyên khi tự xếp lại
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const areaOptions = allAreas.filter((a) => !a.archived || a.id === areaId);
  const conflicts = useMemo(() => {
    const s = parseHHMM(start);
    const en = parseHHMM(end);
    if (s === null || en === null || en <= s) return [];
    return findConflicts({ day, start: s, end: en, fixed: fixedBlocks, plan, prefs, ignoreId: block?.id });
  }, [start, end, day, fixedBlocks, plan, prefs, block?.id]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const s = parseHHMM(start);
    const en = parseHHMM(end);
    if (s === null || en === null) return setError('Nhập giờ theo dạng 08:30.');
    if (en <= s) return setError('Giờ kết thúc phải sau giờ bắt đầu.');
    if (!areaId) return setError('Hãy chọn một lĩnh vực.');
    setError(null);
    setBusy(true);
    const patch = { day, start_min: s, end_min: en, area_id: areaId, title: title.trim() === '' ? null : title.trim(), status, locked };
    const ok = block
      ? await editPlanBlock(block.id, patch)
      : await addPlanBlock({ ...patch, task_id: null, source: 'manual' });
    setBusy(false);
    if (ok) onClose();
  }

  async function onDelete() {
    if (!block || busy) return;
    setBusy(true);
    const ok = await removePlanBlock(block.id);
    setBusy(false);
    if (!ok) return;
    onClose();
    const copy = { ...block, task_id: block.task_id };
    toast.undo('Đã xóa khối học.', () =>
      void addPlanBlock({
        day: copy.day, start_min: copy.start_min, end_min: copy.end_min, area_id: copy.area_id, task_id: copy.task_id,
        title: copy.title, status: copy.status, source: copy.source, locked: copy.locked,
      }),
    );
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="form-row">
        <div className="field">
          <label className="label" htmlFor="blk-day">Ngày</label>
          <select id="blk-day" className="select" value={day} onChange={(e) => setDay(e.target.value)}>
            {days.map((d, i) => (
              <option key={d} value={d}>
                {DOW[i]} {d.slice(8)}/{d.slice(5, 7)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="blk-area">Lĩnh vực</label>
          <select id="blk-area" className="select" value={areaId} onChange={(e) => setAreaId(e.target.value)} data-autofocus>
            {areaOptions.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label" htmlFor="blk-start">Bắt đầu</label>
          <input id="blk-start" type="time" step={300} className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="blk-end">Kết thúc</label>
          <input id="blk-end" type="time" step={300} className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      {error && (
        <p className="field-error" role="alert">
          <IconAlert size={16} />
          {error}
        </p>
      )}
      {conflicts.length > 0 && (
        <Notice tone="warn" title="Khối này trùng giờ">
          Trùng với {conflicts.map((c) => c.label).join(', ')}. Bạn vẫn có thể lưu nếu đó là ý của bạn.
        </Notice>
      )}
      <div className="field">
        <label className="label" htmlFor="blk-title">Ghi chú ngắn (không bắt buộc)</label>
        <input id="blk-title" className="input" value={title} maxLength={120} placeholder="Ví dụ: Chuyên đề 1, bài 1 đến 5" onChange={(e) => setTitle(e.target.value)} />
      </div>
      {block && (
        <div className="field">
          <span className="label">Trạng thái</span>
          <Segmented label="Trạng thái khối học" options={STATUS} value={status} onChange={(v) => v && setStatus(v)} />
        </div>
      )}
      <label className="row" style={{ padding: 0 }}>
        <input type="checkbox" className="check" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
        <span>
          Giữ nguyên khối này khi xếp lại lịch tuần
          <span className="hint" style={{ display: 'block' }}>Khối đã khóa không bị web dời đi. Nếu đã quá giờ mà chưa làm, web vẫn xếp bù phần đó vào khung còn lại.</span>
        </span>
      </label>
      <div className="form-actions">
        {block && (
          <button type="button" className="btn btn-danger" onClick={onDelete} disabled={busy}>Xóa</button>
        )}
        {block && block.status === 'planned' && (
          <Link to={`/focus?block=${block.id}`} className="btn btn-secondary" onClick={onClose}>Học khối này</Link>
        )}
        <button type="button" className="btn btn-quiet" onClick={onClose}>Hủy</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
      </div>
    </form>
  );
}
