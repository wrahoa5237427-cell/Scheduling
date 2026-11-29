import { useState, type CSSProperties, type FormEvent } from 'react';
import { Dialog } from '../../components/Dialog';
import { IconAlert } from '../../components/icons';
import { Segmented } from '../../components/ui';
import { useData } from '../../data/DataProvider';
import { AREA_COLORS, AREA_SUGGESTIONS, DAY_PART_OPTIONS, WEIGHT_OPTIONS, colorVars } from '../../lib/areas';
import type { Area, AreaColor, AreaKind, DayPart } from '../../types';

interface Props {
  open: boolean;
  area: Area | null; // null = thêm mới
  onClose: () => void;
}

export function AreaDialog({ open, area, onClose }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={area ? 'Sửa lĩnh vực' : 'Thêm lĩnh vực'}>
      <AreaForm area={area} onClose={onClose} />
    </Dialog>
  );
}

const KINDS: { value: AreaKind; label: string }[] = [
  { value: 'target', label: 'Mục tiêu tối thiểu' },
  { value: 'limit', label: 'Giới hạn tối đa' },
];

function AreaForm({ area, onClose }: { area: Area | null; onClose: () => void }) {
  const { allAreas, createAreas, editArea } = useData();
  const [name, setName] = useState(area?.name ?? '');
  const [color, setColor] = useState<AreaColor>(area?.color ?? AREA_COLORS[allAreas.length % AREA_COLORS.length].key);
  const [kind, setKind] = useState<AreaKind>(area?.kind ?? 'target');
  const [weight, setWeight] = useState<number>(area?.weight ?? 2);
  const [part, setPart] = useState<DayPart>(area?.preferred_part ?? 'any');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const suggestions = AREA_SUGGESTIONS.filter((s) => !allAreas.some((a) => a.name.toLowerCase() === s.name.toLowerCase()));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) return setError('Hãy đặt tên cho lĩnh vực.');
    if (allAreas.some((a) => a.id !== area?.id && a.name.toLowerCase() === trimmed.toLowerCase())) {
      return setError('Đã có lĩnh vực trùng tên này.');
    }
    setError(null);
    setBusy(true);
    const input = { name: trimmed, color, kind, weight, preferred_part: part };
    const ok = area ? await editArea(area.id, input) : (await createAreas([input])).length === 1;
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      {!area && suggestions.length > 0 && (
        <div className="field">
          <span className="label">Gợi ý nhanh</span>
          <div className="choice-grid">
            {suggestions.slice(0, 6).map((s) => (
              <button
                key={s.name}
                type="button"
                className="choice"
                aria-pressed={name === s.name}
                onClick={() => {
                  setName(s.name);
                  setColor(s.color);
                  setKind(s.kind);
                  setWeight(s.weight);
                  setPart(s.preferred_part);
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="field">
        <label className="label" htmlFor="area-name">Tên lĩnh vực</label>
        <input
          id="area-name"
          className="input"
          value={name}
          maxLength={60}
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
        <span className="label">Màu</span>
        <div className="swatches" role="radiogroup" aria-label="Màu của lĩnh vực">
          {AREA_COLORS.map((c) => (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={color === c.key}
              className="swatch"
              style={colorVars(c.key) as CSSProperties}
              onClick={() => setColor(c.key)}
            >
              <span className="dot" aria-hidden="true" />
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="label">Loại</span>
        <Segmented label="Loại lĩnh vực" options={KINDS} value={kind} onChange={(v) => v && setKind(v)} />
        <span className="hint">
          {kind === 'target'
            ? 'Số giờ tối thiểu bạn muốn dành mỗi tuần. Web sẽ xếp lịch cho lĩnh vực này.'
            : 'Số giờ tối đa nên dùng mỗi tuần (ví dụ lập trình ngoài giờ ôn thi). Web không xếp lịch, chỉ nhắc nhẹ khi vượt.'}
        </span>
      </div>
      {kind === 'target' && (
        <div className="form-row">
          <div className="field">
            <span className="label">Mức ưu tiên khi thiếu thời gian</span>
            <Segmented label="Mức ưu tiên" options={WEIGHT_OPTIONS} value={weight} onChange={(v) => v && setWeight(v)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="area-part">Thích học vào lúc</label>
            <select id="area-part" className="select" value={part} onChange={(e) => setPart(e.target.value as DayPart)}>
              {DAY_PART_OPTIONS.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="form-actions">
        {area && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await editArea(area.id, { archived: !area.archived });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {area.archived ? 'Khôi phục' : 'Lưu trữ'}
          </button>
        )}
        <button type="button" className="btn btn-quiet" onClick={onClose}>Hủy</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
      </div>
    </form>
  );
}
