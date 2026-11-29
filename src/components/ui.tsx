import type { CSSProperties, ReactNode } from 'react';
import { colorVars } from '../lib/areas';
import type { Area } from '../types';
import { IconAlert, IconCheck, IconInfo } from './icons';

export function AreaDot({ area }: { area: Pick<Area, 'color'> | undefined }) {
  const style = area ? (colorVars(area.color) as CSSProperties) : undefined;
  return <span className="dot" style={style} aria-hidden="true" />;
}

/** Tên lĩnh vực luôn đi kèm chấm màu: màu không bao giờ là thông tin duy nhất. */
export function AreaTag({ area }: { area: Pick<Area, 'color' | 'name'> | undefined }) {
  return (
    <span className="tag">
      <AreaDot area={area} />
      {area?.name ?? 'Không rõ'}
    </span>
  );
}

interface MeterProps {
  label: string;
  area?: Pick<Area, 'color'>;
  value: number;
  max: number;
  valueText: string;
  foot?: string;
}
export function Meter({ label, area, value, max, valueText, foot }: MeterProps) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const style = area ? (colorVars(area.color) as CSSProperties) : undefined;
  return (
    <div className="meter" style={style}>
      <div className="meter-head">
        <span className="meter-name">
          {area && <span className="dot" aria-hidden="true" />}
          {label}
        </span>
        <span className="meter-val">{valueText}</span>
      </div>
      <div
        className="meter-bar"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(value, max)}
        aria-valuetext={valueText}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      {foot && <span className="meter-foot">{foot}</span>}
    </div>
  );
}

interface SegmentedProps<T extends string | number> {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
  allowClear?: boolean;
}
export function Segmented<T extends string | number>({ label, options, value, onChange, allowClear }: SegmentedProps<T>) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className="seg-btn"
          onClick={() => onChange(allowClear && o.value === value ? null : o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface NoticeProps {
  tone?: 'info' | 'warn' | 'ok' | 'plain';
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
}
export function Notice({ tone = 'info', title, children, actions }: NoticeProps) {
  const cls = tone === 'info' ? 'notice' : `notice notice-${tone}`;
  const Icon = tone === 'warn' ? IconAlert : tone === 'ok' ? IconCheck : IconInfo;
  return (
    <div className={cls} role="status">
      <Icon size={20} />
      <div className="notice-body">
        {title && <h3>{title}</h3>}
        {children && <p>{children}</p>}
        {actions && <div className="notice-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Skeleton({ height = 20, width = '100%' }: { height?: number; width?: string }) {
  return <div className="skeleton" style={{ height, width }} aria-hidden="true" />;
}
