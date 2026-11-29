import type { Area, AreaColor, AreaId, AreaInput, DayPart } from '../types.ts';
import { allAreaSuggestions } from './profiles.ts';

export const AREA_COLORS: { key: AreaColor; label: string }[] = [
  { key: 'blue', label: 'Xanh dương' },
  { key: 'sky', label: 'Xanh trời' },
  { key: 'teal', label: 'Xanh ngọc' },
  { key: 'green', label: 'Xanh lá' },
  { key: 'amber', label: 'Vàng' },
  { key: 'orange', label: 'Cam' },
  { key: 'rose', label: 'Hồng' },
  { key: 'slate', label: 'Xám' },
];

export const DAY_PART_OPTIONS: { key: DayPart; label: string }[] = [
  { key: 'any', label: 'Lúc nào cũng được' },
  { key: 'morning', label: 'Buổi sáng' },
  { key: 'afternoon', label: 'Buổi chiều' },
  { key: 'evening', label: 'Buổi tối' },
];

export const WEIGHT_OPTIONS: { value: number; label: string }[] = [
  { value: 3, label: 'Cao' },
  { value: 2, label: 'Vừa' },
  { value: 1, label: 'Thấp' },
];

/** Gợi ý khi tạo lĩnh vực mới: gộp từ mọi hồ sơ trong lib/profiles.ts. Người dùng đổi được tên, màu, mức ưu tiên. */
export const AREA_SUGGESTIONS: AreaInput[] = allAreaSuggestions();

export function areaMap(areas: Area[]): Map<AreaId, Area> {
  return new Map(areas.map((a) => [a.id, a]));
}

/** Biến CSS để một phần tử nhận màu của lĩnh vực (soft/line/solid/ink theo theme hiện tại). */
export function colorVars(color: AreaColor): Record<string, string> {
  return {
    '--c-soft': `var(--a-${color}-soft)`,
    '--c-line': `var(--a-${color}-line)`,
    '--c-solid': `var(--a-${color}-solid)`,
    '--c-ink': `var(--a-${color}-ink)`,
  };
}
