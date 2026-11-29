import { useState, type FormEvent } from 'react';
import { Dialog } from '../../components/Dialog';
import { IconAlert } from '../../components/icons';
import { useData } from '../../data/DataProvider';

export function ProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Thêm dự án">
      <ProjectForm onClose={onClose} />
    </Dialog>
  );
}

function ProjectForm({ onClose }: { onClose: () => void }) {
  const { areas, createProject } = useData();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [areaId, setAreaId] = useState(areas[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) return setError('Hãy nhập tên dự án.');
    if (!areaId) return setError('Hãy tạo ít nhất một lĩnh vực trước.');
    setError(null);
    setBusy(true);
    const row = await createProject({ name: trimmed, area_id: areaId, description: description.trim() || null });
    setBusy(false);
    if (row) onClose();
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="field">
        <label className="label" htmlFor="project-name">
          Tên dự án
        </label>
        <input
          id="project-name"
          className="input"
          value={name}
          maxLength={120}
          data-autofocus
          aria-invalid={error !== null}
          onChange={(e) => setName(e.target.value)}
        />
        {error && (
          <p className="field-error" role="alert">
            <IconAlert size={16} />
            {error}
          </p>
        )}
      </div>
      <div className="field">
        <label className="label" htmlFor="project-area">
          Lĩnh vực
        </label>
        <select id="project-area" className="select" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="project-desc">
          Mô tả (không bắt buộc)
        </label>
        <textarea
          id="project-desc"
          className="textarea"
          value={description}
          maxLength={2000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Hủy
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Tạo dự án'}
        </button>
      </div>
    </form>
  );
}
