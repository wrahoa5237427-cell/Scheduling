import type { FixedBlock, FixedBlockInput, FixedKind, PlanBlock, Prefs } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import { fmtMin, isoWeekday } from './time.ts';
import { blocksForDate, leadTime } from './windows.ts';

export interface FixedDraft {
  title: string;
  kind: FixedKind;
  weekdays: number[]; // 1 = thứ Hai ... 7 = Chủ nhật
  date: string | null; // nếu có: chỉ một ngày cụ thể, bỏ qua weekdays
  start: number;
  end: number; // end < start nghĩa là qua nửa đêm
}

/**
 * Biến một yêu cầu thêm việc cố định thành các dòng lưu trữ. Việc qua nửa đêm (ví dụ ngủ 23:00 đến 06:30)
 * được tách thành hai dòng: phần trước nửa đêm và phần sau nửa đêm của ngày kế tiếp.
 */
export function expandFixed(d: FixedDraft): FixedBlockInput[] | { error: string } {
  const title = d.title.trim();
  if (!title) return { error: 'Hãy đặt tên cho mục này.' };
  const ok = (m: number) => Number.isFinite(m) && m >= 0 && m <= 1440;
  if (!ok(d.start) || !ok(d.end)) return { error: 'Giờ không hợp lệ.' };
  if (d.start === d.end) return { error: 'Giờ bắt đầu và kết thúc không được trùng nhau.' };
  const date = d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : null;
  if (!date && d.weekdays.length === 0) return { error: 'Chọn ít nhất một ngày trong tuần, hoặc một ngày cụ thể.' };
  const end = d.end === 0 ? 1440 : d.end;
  const overnight = end < d.start;
  const rows: FixedBlockInput[] = [];
  const push = (weekday: number | null, on_date: string | null, s: number, e: number) =>
    rows.push({ title, kind: d.kind, weekday, on_date, start_min: s, end_min: e });
  if (date) {
    if (overnight) {
      push(null, date, d.start, 1440);
      push(null, addDays(date, 1), 0, end);
    } else push(null, date, d.start, end);
  } else {
    for (const wd of [...new Set(d.weekdays)].filter((x) => x >= 1 && x <= 7).sort()) {
      if (overnight) {
        push(wd, null, d.start, 1440);
        push((wd % 7) + 1, null, 0, end);
      } else push(wd, null, d.start, end);
    }
  }
  return rows.length > 0 ? rows : { error: 'Chọn ít nhất một ngày trong tuần.' };
}

export interface Conflict {
  kind: 'fixed' | 'lead' | 'plan';
  label: string;
  start: number;
  end: number;
}

/** Khối đang định đặt có trùng việc cố định, thời gian chuẩn bị hoặc khối học khác không. Chỉ để cảnh báo, không chặn. */
export function findConflicts(args: {
  day: string;
  start: number;
  end: number;
  fixed: FixedBlock[];
  plan: PlanBlock[];
  prefs: Pick<Prefs, 'transition_min'>;
  ignoreId?: string;
}): Conflict[] {
  const out: Conflict[] = [];
  const hit = (s: number, e: number) => Math.min(e, args.end) > Math.max(s, args.start);
  for (const f of blocksForDate(args.fixed, args.day)) {
    const lead = leadTime(f.kind, args.prefs);
    const title = f.title.trim() || 'Việc cố định';
    if (hit(f.start_min, f.end_min)) out.push({ kind: 'fixed', label: `${title} (${fmtMin(f.start_min)} đến ${fmtMin(f.end_min)})`, start: f.start_min, end: f.end_min });
    else if (lead > 0 && hit(f.start_min - lead, f.start_min)) {
      out.push({ kind: 'lead', label: `thời gian chuẩn bị cho ${title.toLowerCase()}`, start: f.start_min - lead, end: f.start_min });
    }
  }
  for (const p of args.plan) {
    if (p.id === args.ignoreId || p.day !== args.day || p.status === 'skipped') continue;
    if (hit(p.start_min, p.end_min)) out.push({ kind: 'plan', label: `khối học khác (${fmtMin(p.start_min)} đến ${fmtMin(p.end_min)})`, start: p.start_min, end: p.end_min });
  }
  return out;
}

/** Thứ trong tuần của ngày iso (1 đến 7), tiện cho giao diện. */
export const weekdayOf = isoWeekday;
