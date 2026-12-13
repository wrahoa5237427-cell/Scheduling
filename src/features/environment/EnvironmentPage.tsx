import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useToast } from '../../components/Toast';
import { useData } from '../../data/DataProvider';
import { BASELINE_DAYS, EXPERIMENT_DAYS, planExperimentStart } from '../../engine/experiments';
import { ENV_ITEMS, EVIDENCE_LABEL, GATE_APPS } from './catalog';
import type { EnvItem } from './catalog';
import { ExperimentCard } from './ExperimentCard';
import { useExpData } from './useExpData';

function CopyRow({ text }: { text: string }) {
  const toast = useToast();
  return (
    <div className="env-copy">
      <code className="env-code">{text}</code>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            toast.info('Đã sao chép đường dẫn.');
          } catch {
            toast.error('Không sao chép được. Hãy chọn đường dẫn và sao chép thủ công.');
          }
        }}
      >
        Sao chép
      </button>
    </div>
  );
}

export function EnvironmentPage() {
  const { prefs, savePrefs, experiments, startExperiment, today } = useData();
  const toast = useToast();
  const data = useExpData();
  const running = experiments.find((e) => e.status === 'running') ?? null;
  const recent = experiments.filter((e) => e.status !== 'running').slice(0, 4);
  const done = new Set(prefs.env_done);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const { hash } = useLocation();

  // Liên kết dạng /environment#gate: cuộn tới mục đó và mở sẵn phần Cách làm.
  useEffect(() => {
    if (!hash) return;
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    el.querySelector('details')?.setAttribute('open', '');
  }, [hash]);

  async function toggleDone(id: string) {
    await savePrefs({ env_done: done.has(id) ? prefs.env_done.filter((x) => x !== id) : [...prefs.env_done, id] });
  }

  async function begin(item: EnvItem) {
    if (!item.metric) return;
    const plan = planExperimentStart(item.metric, today, BASELINE_DAYS, data);
    const ok = await startExperiment({ kind: item.id, metric: item.metric, start_day: plan.startDay, days: EXPERIMENT_DAYS, baseline_days: BASELINE_DAYS });
    if (ok) {
      toast.info(
        plan.waitDays === 0
          ? `Bắt đầu thử từ hôm nay. Sau ${EXPERIMENT_DAYS} ngày web so với ${BASELINE_DAYS} ngày trước đó.`
          : `Cần thêm ${plan.waitDays} ngày số liệu để đối chiếu. Thay đổi bắt đầu từ ngày ${plan.startDay.slice(8)}/${plan.startDay.slice(5, 7)}.`,
      );
    }
  }

  return (
    <div className="page page-narrow">
      <header className="page-head">
        <h1>Dọn môi trường</h1>
        <p className="muted">
          Thư viện hướng dẫn từng thay đổi cho iPhone và Android, kèm thử nghiệm 14 ngày để tự đo. Bằng chứng chung khác nhau từng việc, nên web không khẳng định mẹo nào đúng với bạn.
        </p>
        <p className="hint">
          Muốn đi theo từng bước có thứ tự? Dùng <Link to="/detox">Trại cai nghiện</Link>: chương trình 4 cấp dùng lại các hướng dẫn này.
        </p>
      </header>

      <section className="section" aria-labelledby="env-exp">
        <div className="section-head"><h2 id="env-exp">Thử nghiệm</h2></div>
        {running ? (
          <ExperimentCard exp={running} />
        ) : (
          <p className="hint">
            Chưa có thử nghiệm nào đang chạy. Chọn một thay đổi bên dưới rồi bấm Thử {EXPERIMENT_DAYS} ngày. Mỗi lần chỉ thử một thay đổi để kết quả không bị trộn.
          </p>
        )}
        {recent.map((e) => (
          <ExperimentCard key={e.id} exp={e} />
        ))}
      </section>

      <section className="section" aria-labelledby="env-list">
        <div className="section-head"><h2 id="env-list">Danh sách thay đổi</h2></div>
        {ENV_ITEMS.map((item) => (
          <article key={item.id} id={item.id} className="env-item">
            <div className="env-head">
              <h3>{item.title}</h3>
              <span className="ev-tag">{EVIDENCE_LABEL[item.evidence]}</span>
            </div>
            <p className="muted">{item.why}</p>
            <details className="env-how">
              <summary>Cách làm</summary>
              <p><b>iPhone</b></p>
              <ol>{item.ios.map((t) => <li key={t}>{t}</li>)}</ol>
              <p><b>Android</b></p>
              <ol>{item.android.map((t) => <li key={t}>{t}</li>)}</ol>
              {item.gate && (
                <>
                  <p><b>Đường dẫn để dán vào hành động Mở URL</b></p>
                  <CopyRow text={`${origin}/pause?from=shortcut`} />
                  {GATE_APPS.map((a) => (
                    <CopyRow key={a} text={`${origin}/pause?from=shortcut&app=${a}`} />
                  ))}
                  <p>Mở thử ngay để xem cổng trông thế nào:</p>
                  <div><Link to="/pause?from=today" className="btn btn-quiet btn-sm">Thử Khoan đã</Link></div>
                </>
              )}
            </details>
            <div className="cluster">
              <label className="check-line">
                <input type="checkbox" className="check" checked={done.has(item.id)} onChange={() => void toggleDone(item.id)} />
                <span>Mình đã làm</span>
              </label>
              {item.metric && (
                <button type="button" className="btn btn-secondary" disabled={running !== null} onClick={() => void begin(item)}>
                  Thử {EXPERIMENT_DAYS} ngày
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
