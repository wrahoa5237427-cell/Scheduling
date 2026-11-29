import { useMemo, useState, type FormEvent } from 'react';
import { Dialog } from '../../components/Dialog';
import { IconAlert, IconTrash } from '../../components/icons';
import { Segmented } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { expandFixed } from '../../engine/fixed';
import { fmtMin, parseHHMM } from '../../engine/time';
import type { FixedBlock, FixedKind } from '../../types';
import { DOW } from './WeekGrid';

export const KIND_OPTIONS: { value: FixedKind; label: string }[] = [
  { value: 'school', label: 'Học ở trường' },
  { value: 'class', label: 'Học thêm, lớp ngoài' },
  { value: 'meal', label: 'Ăn uống' },
  { value: 'chore', label: 'Việc nhà' },
  { value: 'commute', label: 'Đi lại' },
  { value: 'sleep', label: 'Ngủ' },
  { value: 'other', label: 'Việc khác' },
];

interface Template {
  label: string;
  title: string;
  kind: FixedKind;
  days: number[];
  start: string;
  end: string;
}
const TEMPLATES: Template[] = [
  { label: 'Học sáng, T2 đến T7', title: 'Học ở trường (sáng)', kind: 'school', days: [1, 2, 3, 4, 5, 6], start: '07:00', end: '11:30' },
  { label: 'Học chiều, T2 đến T6', title: 'Học ở trường (chiều)', kind: 'school', days: [1, 2, 3, 4, 5], start: '12:30', end: '17:15' },
  { label: 'Ăn trưa', title: 'Ăn trưa', kind: 'meal', days: [1, 2, 3, 4, 5, 6, 7], start: '11:30', end: '12:15' },
  { label: 'Ăn tối', title: 'Ăn tối', kind: 'meal', days: [1, 2, 3, 4, 5, 6, 7], start: '18:30', end: '19:15' },
];

const MODES = [
  { value: 'weekly' as const, label: 'Lặp hằng tuần' },
  { value: 'once' as const, label: 'Một ngày cụ thể' },
];

const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function FixedBlocksDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Lịch cố định">
      <Body onClose={onClose} />
    </Dialog>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const { fixedBlocks, addFixedBlocks, removeFixedBlock, prefs, today } = useData();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<FixedKind>('school');
  const [mode, setMode] = useState<'weekly' | 'once'>('weekly');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [date, setDate] = useState(today);
  const [start, setStart] = useState('12:30');
  const [end, setEnd] = useState('17:15');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; block: FixedBlock; ids: string[]; weekdays: number[] }>();
    for (const b of fixedBlocks.filter((x) => x.weekday !== null)) {
      const key = `${b.title}|${b.kind}|${b.start_min}|${b.end_min}`;
      const g = map.get(key) ?? { key, block: b, ids: [], weekdays: [] };
      g.ids.push(b.id);
      g.weekdays.push(b.weekday as number);
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => a.block.start_min - b.block.start_min);
  }, [fixedBlocks]);
  const oneOffs = useMemo(
    () => fixedBlocks.filter((b) => b.on_date !== null).sort((a, b) => ((a.on_date as string) + String(a.start_min).padStart(4, '0') < (b.on_date as string) + String(b.start_min).padStart(4, '0') ? -1 : 1)),
    [fixedBlocks],
  );

  function applyTemplate(t: Template) {
    setTitle(t.title);
    setKind(t.kind);
    setMode('weekly');
    setDays(t.days);
    setStart(t.start);
    setEnd(t.end);
    setError(null);
  }
  function toggleDay(d: number) {
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const s = parseHHMM(start);
    const en = parseHHMM(end);
    if (s === null || en === null) return setError('Nhập giờ theo dạng 12:30.');
    const rows = expandFixed({ title, kind, weekdays: mode === 'weekly' ? days : [], date: mode === 'once' ? date : null, start: s, end: en });
    if ('error' in rows) return setError(rows.error);
    setError(null);
    setBusy(true);
    const ok = await addFixedBlocks(rows);
    setBusy(false);
    if (ok) setTitle('');
  }

  const overnight = (() => {
    const s = parseHHMM(start);
    const en = parseHHMM(end);
    return s !== null && en !== null && en !== 0 && en < s;
  })();

  return (
    <div className="stack">
      <p className="muted">
        Khai báo những khoảng thời gian không thể học (tiết học, bữa ăn, việc nhà, giấc ngủ). Web chỉ xếp giờ học vào phần còn lại
        {prefs.transition_min > 0 ? `, và chừa ${prefs.transition_min} phút chuẩn bị trước giờ đi học` : ''}.
      </p>
      {(groups.length > 0 || oneOffs.length > 0) && (
        <ul className="fixed-list">
          {groups.map((g) => (
            <li key={g.key}>
              <div className="row-main">
                <div className="row-title">{g.block.title}</div>
                <div className="row-meta">
                  <span className="num">{fmtMin(g.block.start_min)} đến {fmtMin(g.block.end_min)}</span>
                  <span>{g.weekdays.sort().map((d) => DOW[d - 1]).join(' ')}</span>
                </div>
              </div>
              <button type="button" className="icon-btn" aria-label={`Xóa ${g.block.title}`} onClick={() => void Promise.all(g.ids.map((id) => removeFixedBlock(id)))}>
                <IconTrash size={18} />
              </button>
            </li>
          ))}
          {oneOffs.map((b) => (
            <li key={b.id}>
              <div className="row-main">
                <div className="row-title">{b.title}</div>
                <div className="row-meta">
                  <span className="num">{dmy(b.on_date as string)}</span>
                  <span className="num">{fmtMin(b.start_min)} đến {fmtMin(b.end_min)}</span>
                  <span>một lần</span>
                </div>
              </div>
              <button type="button" className="icon-btn" aria-label={`Xóa ${b.title} ngày ${dmy(b.on_date as string)}`} onClick={() => void removeFixedBlock(b.id)}>
                <IconTrash size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="form" onSubmit={onSubmit}>
        <div className="field">
          <span className="label">Mẫu nhanh</span>
          <div className="choice-grid">
            {TEMPLATES.map((t) => (
              <button key={t.label} type="button" className="choice" aria-pressed={false} onClick={() => applyTemplate(t)}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="fx-title">Tên</label>
            <input id="fx-title" className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="fx-kind">Loại</label>
            <select id="fx-kind" className="select" value={kind} onChange={(e) => setKind(e.target.value as FixedKind)}>
              {KIND_OPTIONS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <span className="label">Khi nào</span>
          <Segmented label="Kiểu lặp" options={MODES} value={mode} onChange={(v) => v && setMode(v)} />
        </div>
        {mode === 'weekly' ? (
          <div className="field">
            <span className="label">Các ngày</span>
            <div className="day-picks">
              {DOW.map((label, i) => (
                <button key={label} type="button" className="choice" aria-pressed={days.includes(i + 1)} onClick={() => toggleDay(i + 1)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="field">
            <label className="label" htmlFor="fx-date">Ngày</label>
            <input id="fx-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
            <span className="hint">Dùng cho ngày thi, ngày đi khám, ngày nghỉ lễ có lịch riêng.</span>
          </div>
        )}
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="fx-start">Bắt đầu</label>
            <input id="fx-start" type="time" step={300} className="input" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="fx-end">Kết thúc</label>
            <input id="fx-end" type="time" step={300} className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        {overnight && <p className="hint">Giờ kết thúc sớm hơn giờ bắt đầu nên mục này được hiểu là qua nửa đêm, và sẽ được tách thành hai phần ở hai ngày liền nhau.</p>}
        {error && (
          <p className="field-error" role="alert">
            <IconAlert size={16} />
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Đóng</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Thêm vào lịch'}</button>
        </div>
      </form>
    </div>
  );
}
