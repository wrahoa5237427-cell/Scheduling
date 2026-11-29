import { useData } from '../../data/DataProvider';
import { evaluateExperiment } from '../../engine/experiments';
import { experimentCopy } from '../../engine/scrollcopy';
import type { Experiment } from '../../types';
import { itemTitle } from './catalog';
import { useExpData } from './useExpData';

/** Kết quả một thử nghiệm bản thân: luôn nói rõ còn thiếu gì, luôn gọi là "dấu hiệu", không phải bằng chứng. */
export function ExperimentCard({ exp }: { exp: Experiment }) {
  const { today, finishExperiment } = useData();
  const data = useExpData();
  const r = evaluateExperiment(exp, today, data);
  const copy = experimentCopy(r, exp.metric);
  const finished = exp.status !== 'running';
  return (
    <section className="exp" aria-label={itemTitle(exp.kind)}>
      <div>
        <h3>{itemTitle(exp.kind)}</h3>
        <p className="muted">
          {finished ? (exp.status === 'done' ? 'Đã lưu kết quả' : 'Đã dừng') : r.state === 'waiting' ? 'Chờ đủ dữ liệu' : r.state === 'running' ? 'Đang thử' : 'Hết thời gian thử'}
        </p>
      </div>
      <div>
        <p><b>{copy.title}</b></p>
        <p className="muted">{copy.body}</p>
      </div>
      {!finished && (
        <div className="cluster">
          {r.state === 'complete' && (
            <button type="button" className="btn btn-secondary" onClick={() => void finishExperiment(exp.id, 'done')}>
              Lưu kết quả và đóng
            </button>
          )}
          <button type="button" className="btn btn-quiet" onClick={() => void finishExperiment(exp.id, 'stopped')}>
            Dừng thử nghiệm
          </button>
        </div>
      )}
    </section>
  );
}
