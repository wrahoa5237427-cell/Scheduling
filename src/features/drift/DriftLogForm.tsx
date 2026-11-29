import { useState, type FormEvent } from 'react';
import { useData } from '../../data/DataProvider';
import { SOURCES, TRIGGERS } from '../../engine/drift';
import { SOURCE_LABEL, TRIGGER_LABEL, WORTH_LABEL } from '../../engine/scrollcopy';
import type { DriftSource, DriftTrigger, DriftWorth } from '../../types';

const PRESETS = [5, 10, 20, 30, 60];
const WORTHS: DriftWorth[] = ['worth', 'neutral', 'not_worth'];

/**
 * Ghi nhanh một lần vừa lướt. Chỉ cần số phút và loại; phần chi tiết (lý do, có đáng không, có hẹn trước)
 * nằm trong mục mở rộng để việc ghi luôn mất vài giây, vì ghi càng nặng nề thì người ta càng bỏ.
 */
export function DriftLogForm({ onSaved }: { onSaved?: () => void }) {
  const { addDrift, today } = useData();
  const [minutes, setMinutes] = useState('');
  const [source, setSource] = useState<DriftSource>('feed');
  const [trigger, setTrigger] = useState<DriftTrigger | null>(null);
  const [worth, setWorth] = useState<DriftWorth | null>(null);
  const [planned, setPlanned] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const m = Math.round(Number(minutes));
    if (!(m >= 1 && m <= 720)) {
      setError('Nhập số phút từ 1 đến 720.');
      return;
    }
    setError('');
    setBusy(true);
    const d = new Date();
    const nowMin = d.getHours() * 60 + d.getMinutes();
    const row = await addDrift({
      day: today,
      at_min: Math.min(1439, Math.max(0, nowMin - m)),
      minutes: m,
      source,
      trigger,
      worth,
      planned,
      via: 'manual',
    });
    setBusy(false);
    if (row) {
      setMinutes('');
      setTrigger(null);
      setWorth(null);
      setPlanned(false);
      onSaved?.();
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="field">
        <label className="label" htmlFor="drift-min">Bạn vừa lướt bao lâu?</label>
        <div className="input-unit">
          <input
            id="drift-min"
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={720}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            aria-invalid={error !== ''}
            aria-describedby={error ? 'drift-min-err' : undefined}
          />
          <span>phút</span>
        </div>
        <div className="presets" role="group" aria-label="Số phút nhanh">
          {PRESETS.map((p) => (
            <button key={p} type="button" className="choice" aria-pressed={minutes === String(p)} onClick={() => setMinutes(String(p))}>
              {p} phút
            </button>
          ))}
        </div>
        {error && <p id="drift-min-err" className="field-error">{error}</p>}
      </div>
      <div className="field">
        <span className="label" id="drift-src">Lướt gì?</span>
        <div className="presets" role="group" aria-labelledby="drift-src">
          {SOURCES.map((s) => (
            <button key={s} type="button" className="choice" aria-pressed={source === s} onClick={() => setSource(s)}>
              {SOURCE_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      <details className="drift-details">
        <summary>Thêm chi tiết (không bắt buộc)</summary>
        <div className="field">
          <span className="label" id="drift-trig">Điều gì kéo bạn vào?</span>
          <div className="presets" role="group" aria-labelledby="drift-trig">
            {TRIGGERS.map((t) => (
              <button key={t} type="button" className="choice" aria-pressed={trigger === t} onClick={() => setTrigger(trigger === t ? null : t)}>
                {TRIGGER_LABEL[t]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="label" id="drift-worth">Nhìn lại, lần này thấy thế nào?</span>
          <div className="presets" role="group" aria-labelledby="drift-worth">
            {WORTHS.map((w) => (
              <button key={w} type="button" className="choice" aria-pressed={worth === w} onClick={() => setWorth(worth === w ? null : w)}>
                {WORTH_LABEL[w]}
              </button>
            ))}
          </div>
        </div>
        <label className="check-line">
          <input type="checkbox" className="check" checked={planned} onChange={(e) => setPlanned(e.target.checked)} />
          <span>Mình đã hẹn trước lần này</span>
        </label>
      </details>
      <button type="submit" className="btn btn-secondary" disabled={busy}>
        {busy ? 'Đang ghi…' : 'Ghi lần lướt'}
      </button>
    </form>
  );
}
