import { Link } from 'react-router-dom';
import { EVIDENCE_LABEL, EVIDENCE_MEANING, SOURCES } from '../../engine/detoxCatalog';
import type { DetoxTask, Evidence } from '../../engine/detoxCatalog';

export function EvidenceTag({ evidence }: { evidence: Evidence }) {
  return (
    <span className={`ev-tag dtx-ev-${evidence}`} title={EVIDENCE_MEANING[evidence]}>
      Bằng chứng: {EVIDENCE_LABEL[evidence]}
    </span>
  );
}

export function SourceList({ ids }: { ids: readonly string[] }) {
  return (
    <ul className="dtx-sources">
      {ids.map((id) => {
        const s = SOURCES[id];
        if (!s) return null;
        return (
          <li key={id}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">{s.cite}</a>
            <span className="muted dtx-finding">{s.finding}</span>
          </li>
        );
      })}
    </ul>
  );
}

interface Props {
  task: DetoxTask;
  done: boolean;
  disabled?: boolean;
  onToggle: () => void;
}

export function TaskCard({ task, done, disabled, onToggle }: Props) {
  const auto = task.auto !== undefined;
  return (
    <article className="dtx-task" id={`task-${task.id}`}>
      <label className="check-line">
        <input type="checkbox" className="check" checked={done} disabled={auto || disabled} onChange={onToggle} />
        <span><b>{task.title}</b></span>
      </label>
      <p className="muted">{task.how}</p>
      <div className="cluster">
        <EvidenceTag evidence={task.evidence} />
        <span className="hint">{task.kind === 'daily' ? 'Làm mỗi ngày' : 'Làm một lần, giữ nguyên'}</span>
        {auto && <span className="hint">Tự tính từ nút Khoan đã</span>}
      </div>
      {task.needsAdult && (
        <p className="hint">Nếu bạn dưới 16 tuổi, hãy nói với bố mẹ hoặc một người lớn bạn tin trước khi làm việc này.</p>
      )}
      <details className="dtx-why">
        <summary>Vì sao việc này, và bằng chứng</summary>
        <div className="dtx-why-body">
          <p>{task.why}</p>
          <p><b>Giới hạn của bằng chứng:</b> {task.caveat}</p>
          {task.counter && (
            <>
              <p><b>Điều còn tranh cãi:</b> {task.counter}</p>
              {task.counterSources && <SourceList ids={task.counterSources} />}
            </>
          )}
          <p><b>Nguồn</b></p>
          <SourceList ids={task.sources} />
          <p className="hint">Nhãn "{EVIDENCE_LABEL[task.evidence]}": {EVIDENCE_MEANING[task.evidence]}</p>
        </div>
      </details>
      <div className="cluster">
        {task.envId && <Link to={`/environment#${task.envId}`} className="btn btn-quiet btn-sm">Cách làm chi tiết</Link>}
        {auto && <Link to="/pause?from=today" className="btn btn-quiet btn-sm">Mở Khoan đã</Link>}
      </div>
    </article>
  );
}
