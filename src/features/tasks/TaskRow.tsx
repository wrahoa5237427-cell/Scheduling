import { Link } from 'react-router-dom';
import { IconEdit, IconPlay } from '../../components/icons';
import { AreaTag } from '../../components/ui';
import { formatDueLabel } from '../../lib/dates';
import type { Area, Task } from '../../types';

/** "Hôm nay" viết thường giữa câu được, còn "CN 22/11" thì giữ nguyên. */
function dueText(label: string): string {
  return /^(Hôm|Ngày)/.test(label) ? label.toLowerCase() : label;
}

interface TaskRowProps {
  task: Task;
  area: Area | undefined;
  today: string;
  onToggle: (done: boolean) => void;
  onEdit: () => void;
}

export function TaskRow({ task, area, today, onToggle, onEdit }: TaskRowProps) {
  const done = task.status === 'DONE';
  const overdue = !done && task.due_date !== null && task.due_date < today;
  return (
    <li className={done ? 'task-row is-done' : 'task-row'}>
      <label className="check-wrap">
        <input
          type="checkbox"
          className="check"
          checked={done}
          onChange={(e) => onToggle(e.target.checked)}
          aria-label={`${done ? 'Bỏ đánh dấu xong' : 'Đánh dấu xong'}: ${task.title}`}
        />
      </label>
      <div className="task-main">
        <div className="task-title">{task.title}</div>
        <div className="task-meta">
          <AreaTag area={area} />
          {task.due_date && (
            <span>
              {overdue ? 'Đã qua hạn, ' : 'Hạn '}
              {dueText(formatDueLabel(task.due_date, today))}
            </span>
          )}
          {task.estimated_minutes !== null && <span>{task.estimated_minutes} phút</span>}
          {task.priority === 'HIGH' && !done && <span>Ưu tiên cao</span>}
        </div>
      </div>
      <div className="task-actions">
        {!done && (
          <Link to={`/focus?task=${task.id}`} className="icon-btn" aria-label={`Học việc này: ${task.title}`}>
            <IconPlay size={18} />
          </Link>
        )}
        <button type="button" className="icon-btn" onClick={onEdit} aria-label={`Sửa việc: ${task.title}`}>
          <IconEdit size={18} />
        </button>
      </div>
    </li>
  );
}
