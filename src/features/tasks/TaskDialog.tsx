import { useState, type FormEvent } from 'react';
import { Dialog } from '../../components/Dialog';
import { IconAlert } from '../../components/icons';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import type { AreaId, Priority, Task, TaskInput } from '../../types';

interface TaskDialogProps {
  open: boolean;
  /** null = tạo mới */
  task: Task | null;
  initial?: Partial<TaskInput>;
  onClose: () => void;
}

export function TaskDialog({ open, task, initial, onClose }: TaskDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={task ? 'Sửa việc' : 'Thêm việc'}>
      <TaskForm task={task} initial={initial} onClose={onClose} />
    </Dialog>
  );
}

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'HIGH', label: 'Cao' },
  { value: 'MEDIUM', label: 'Vừa' },
  { value: 'LOW', label: 'Thấp' },
];

function toInput(t: Task): TaskInput {
  return {
    title: t.title,
    description: t.description,
    area_id: t.area_id,
    project_id: t.project_id,
    priority: t.priority,
    due_date: t.due_date,
    estimated_minutes: t.estimated_minutes,
  };
}

function TaskForm({ task, initial, onClose }: { task: Task | null; initial?: Partial<TaskInput>; onClose: () => void }) {
  const { areas, allAreas, projects, createTask, editTask, removeTask } = useData();
  const toast = useToast();
  const [title, setTitle] = useState(task?.title ?? initial?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? initial?.description ?? '');
  const [areaId, setAreaId] = useState<AreaId>(task?.area_id ?? initial?.area_id ?? areas[0]?.id ?? '');
  const [projectId, setProjectId] = useState<string>(task?.project_id ?? initial?.project_id ?? '');
  const [priority, setPriority] = useState<Priority>(task?.priority ?? initial?.priority ?? 'MEDIUM');
  const [due, setDue] = useState<string>(task ? (task.due_date ?? '') : (initial?.due_date ?? ''));
  const [estimate, setEstimate] = useState<string>(String(task?.estimated_minutes ?? initial?.estimated_minutes ?? ''));
  const [titleError, setTitleError] = useState<string | null>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Việc đang sửa có thể thuộc lĩnh vực đã lưu trữ: vẫn hiển thị để không mất liên kết.
  const areaOptions = allAreas.filter((a) => !a.archived || a.id === areaId);
  const projectOptions = projects.filter((p) => p.area_id === areaId && (p.status === 'ACTIVE' || p.id === projectId));

  function onAreaChange(next: AreaId) {
    setAreaId(next);
    const current = projects.find((p) => p.id === projectId);
    if (current && current.area_id !== next) setProjectId('');
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const trimmed = title.trim();
    setTitleError(null);
    setEstimateError(null);
    if (!trimmed) {
      setTitleError('Hãy nhập tên việc.');
      return;
    }
    if (!areaId) {
      setTitleError('Hãy tạo ít nhất một lĩnh vực trước khi thêm việc.');
      return;
    }
    const est = estimate.trim() === '' ? null : Number(estimate);
    if (est !== null && (!Number.isInteger(est) || est < 1 || est > 1440)) {
      setEstimateError('Nhập số phút nguyên từ 1 đến 1440.');
      return;
    }
    const input: TaskInput = {
      title: trimmed,
      description: description.trim() === '' ? null : description.trim(),
      area_id: areaId,
      project_id: projectId === '' ? null : projectId,
      priority,
      due_date: due === '' ? null : due,
      estimated_minutes: est,
    };
    setBusy(true);
    const ok = task ? await editTask(task.id, input) : (await createTask(input)) !== null;
    setBusy(false);
    if (ok) onClose();
  }

  async function onDelete() {
    if (!task || busy) return;
    setBusy(true);
    const removed = await removeTask(task.id);
    setBusy(false);
    if (!removed) return;
    onClose();
    toast.undo('Đã xóa việc.', () => void createTask(toInput(removed)));
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="field">
        <label className="label" htmlFor="task-title">
          Tên việc
        </label>
        <input
          id="task-title"
          className="input"
          value={title}
          maxLength={200}
          data-autofocus
          aria-invalid={titleError !== null}
          aria-describedby={titleError ? 'task-title-err' : undefined}
          onChange={(e) => setTitle(e.target.value)}
        />
        {titleError && (
          <p id="task-title-err" className="field-error" role="alert">
            <IconAlert size={16} />
            {titleError}
          </p>
        )}
      </div>
      <div className="field">
        <label className="label" htmlFor="task-desc">
          Ghi chú (không bắt buộc)
        </label>
        <textarea
          id="task-desc"
          className="textarea"
          value={description}
          maxLength={5000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label" htmlFor="task-area">
            Lĩnh vực
          </label>
          <select id="task-area" className="select" value={areaId} onChange={(e) => onAreaChange(e.target.value)}>
            {areaOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="task-project">
            Dự án
          </label>
          <select id="task-project" className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Không thuộc dự án</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label className="label" htmlFor="task-due">
            Hạn
          </label>
          <input id="task-due" type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="task-priority">
            Ưu tiên
          </label>
          <select id="task-priority" className="select" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="task-est">
            Ước lượng (phút)
          </label>
          <input
            id="task-est"
            className="input"
            inputMode="numeric"
            value={estimate}
            aria-invalid={estimateError !== null}
            onChange={(e) => setEstimate(e.target.value.replace(/[^\d]/g, ''))}
          />
          {estimateError && (
            <p className="field-error" role="alert">
              <IconAlert size={16} />
              {estimateError}
            </p>
          )}
        </div>
      </div>
      <div className="form-actions">
        {task && (
          <button type="button" className="btn btn-danger" onClick={onDelete} disabled={busy}>
            Xóa việc
          </button>
        )}
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Hủy
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
    </form>
  );
}
