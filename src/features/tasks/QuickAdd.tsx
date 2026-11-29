import { useRef, useState, type FormEvent } from 'react';
import { IconPlus } from '../../components/icons';
import { useData } from '../../data/DataProvider';
import { TaskDialog } from './TaskDialog';

const ESTIMATES = [10, 15, 25, 40, 60, 90];

export function QuickAdd({ defaultDue }: { defaultDue: string | null }) {
  const { areas, createTask } = useData();
  const [title, setTitle] = useState('');
  const [areaId, setAreaId] = useState('');
  const [due, setDue] = useState(defaultDue ?? '');
  const [estimate, setEstimate] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const effectiveArea = areas.some((a) => a.id === areaId) ? areaId : (areas[0]?.id ?? '');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || busy || !effectiveArea) return;
    setBusy(true);
    const row = await createTask({
      title: trimmed,
      description: null,
      area_id: effectiveArea,
      project_id: null,
      priority: 'MEDIUM',
      due_date: due === '' ? null : due,
      estimated_minutes: estimate === '' ? null : Number(estimate),
    });
    setBusy(false);
    if (row) {
      setTitle('');
      inputRef.current?.focus();
    }
  }

  if (areas.length === 0) return null;

  return (
    <>
      <form className={title.trim() !== '' ? 'quick-add has-text' : 'quick-add'} onSubmit={onSubmit}>
        <div className="quick-add-row">
          <label className="sr-only" htmlFor="quick-title">
            Tên việc mới
          </label>
          <input
            id="quick-title"
            ref={inputRef}
            className="input"
            placeholder="Thêm việc, ví dụ: Làm bài hình học trang 24"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || title.trim() === ''}>
            <IconPlus size={18} />
            Thêm
          </button>
        </div>
        <div className="quick-add-opts">
          <label className="sr-only" htmlFor="quick-area">
            Lĩnh vực
          </label>
          <select id="quick-area" className="select input-sm" value={effectiveArea} onChange={(e) => setAreaId(e.target.value)}>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="quick-due">
            Hạn
          </label>
          <input id="quick-due" type="date" className="input input-sm" value={due} onChange={(e) => setDue(e.target.value)} />
          <label className="sr-only" htmlFor="quick-est">
            Ước lượng thời gian
          </label>
          <select id="quick-est" className="select input-sm" value={estimate} onChange={(e) => setEstimate(e.target.value)}>
            <option value="">Chưa ước lượng</option>
            {ESTIMATES.map((m) => (
              <option key={m} value={m}>
                {m} phút
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setDetail(true)}>
            Thêm chi tiết
          </button>
        </div>
      </form>
      <TaskDialog
        open={detail}
        task={null}
        initial={{ title, area_id: effectiveArea, due_date: due === '' ? null : due }}
        onClose={() => setDetail(false)}
      />
    </>
  );
}
