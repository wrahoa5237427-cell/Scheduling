import { IconCheck } from '../../components/icons';
import { LEVEL_SHORT, LEVELS } from '../../engine/detoxCatalog';
import type { DetoxLevel } from '../../types';

/** Bốn cấp trên một thanh: cấp đã qua có dấu tích, cấp hiện tại nổi bật, cấp chưa tới mờ. */
export function LevelStepper({ level, max }: { level: DetoxLevel; max: DetoxLevel }) {
  return (
    <ol className="dtx-steps" aria-label={`Đang ở cấp ${level} trong 4 cấp`}>
      {LEVELS.map((l) => (
        <li
          key={l}
          className="dtx-step"
          data-state={l < level ? 'done' : l === level ? 'current' : 'todo'}
          data-beyond={l > max ? 'true' : undefined}
          aria-current={l === level ? 'step' : undefined}
        >
          <span className="dtx-step-dot">{l < level ? <IconCheck size={14} /> : l}</span>
          <span className="dtx-step-name">{LEVEL_SHORT[l]}</span>
        </li>
      ))}
    </ol>
  );
}
