// Hồ sơ người dùng cho màn thiết lập lần đầu. Hàm thuần, không import React, test được.
// Mỗi người một khác: các hồ sơ chỉ là điểm xuất phát (gợi ý lĩnh vực, giờ giấc, kiểu lịch cố định), mọi thứ đều sửa được.
import type { AreaInput, DayPart, DriftSource, FixedBlockInput } from '../types.ts';
import { parseHHMM } from '../engine/time.ts';

export type ProfileId = 'school' | 'university' | 'work' | 'self' | 'custom';
/** shifts: lớp học theo buổi từng ngày. work: một khung giờ làm việc cho các ngày chọn. none: chưa có lịch cố định. */
export type FixedMode = 'shifts' | 'work' | 'none';

export interface Profile {
  id: ProfileId;
  label: string;
  hint: string;
  areas: AreaInput[];
  fixed: FixedMode;
  wake: string;
  latest: string;
  transition: number;
  best: DayPart;
}

const a = (name: string, color: AreaInput['color'], weight: number, part: DayPart = 'any'): AreaInput => ({
  name, color, kind: 'target', weight, preferred_part: part,
});

export const PROFILES: readonly Profile[] = [
  {
    id: 'school',
    label: 'Học sinh',
    hint: 'Có lịch học ở trường, bạn chọn buổi học từng ngày.',
    areas: [
      a('Bài tập ở trường', 'blue', 2), a('Toán', 'amber', 3), a('Tiếng Anh', 'teal', 2), a('Vật lý', 'sky', 2),
      a('Hóa học', 'green', 2), a('Ôn lại bài cũ', 'rose', 1, 'evening'), a('Đọc sách', 'orange', 1, 'evening'),
    ],
    fixed: 'shifts', wake: '06:30', latest: '22:00', transition: 30, best: 'any',
  },
  {
    id: 'university',
    label: 'Sinh viên',
    hint: 'Lịch lớp thay đổi theo ngày, bạn thêm từng lớp ở mục Tuần sau khi thiết lập xong.',
    areas: [
      a('Môn học trên lớp', 'blue', 2), a('Tự học và ôn thi', 'amber', 3), a('Đồ án, bài tập lớn', 'sky', 2),
      a('Ngoại ngữ', 'teal', 2), a('Kỹ năng, dự án cá nhân', 'green', 1), a('Đọc sách', 'orange', 1, 'evening'),
    ],
    fixed: 'none', wake: '07:00', latest: '23:00', transition: 30, best: 'any',
  },
  {
    id: 'work',
    label: 'Người đi làm',
    hint: 'Có giờ làm cố định, học thêm ngoài giờ.',
    areas: [
      a('Học thêm, nâng kỹ năng', 'blue', 3), a('Ngoại ngữ', 'teal', 2), a('Chứng chỉ, kỳ thi', 'sky', 2),
      a('Dự án cá nhân', 'amber', 2), a('Đọc sách', 'orange', 1, 'evening'),
    ],
    fixed: 'work', wake: '06:30', latest: '22:30', transition: 45, best: 'any',
  },
  {
    id: 'self',
    label: 'Tự học, làm tự do',
    hint: 'Bạn tự sắp xếp thời gian cả ngày.',
    areas: [
      a('Việc chính', 'blue', 3), a('Học một kỹ năng mới', 'amber', 2), a('Ngoại ngữ', 'teal', 2),
      a('Dự án cá nhân', 'green', 2), a('Đọc sách', 'orange', 1, 'evening'),
    ],
    fixed: 'none', wake: '07:00', latest: '22:30', transition: 15, best: 'any',
  },
  {
    id: 'custom',
    label: 'Tự thiết lập',
    hint: 'Bắt đầu từ danh sách trống, bạn tự thêm lĩnh vực của mình.',
    areas: [],
    fixed: 'none', wake: '06:30', latest: '22:00', transition: 15, best: 'any',
  },
];

export const profileById = (id: ProfileId): Profile => PROFILES.find((p) => p.id === id) ?? PROFILES[PROFILES.length - 1];

/** Gợi ý khi tạo lĩnh vực mới ở mục Mục tiêu: gộp mọi hồ sơ, bỏ trùng tên. */
export function allAreaSuggestions(): AreaInput[] {
  const seen = new Set<string>();
  const out: AreaInput[] = [];
  for (const p of PROFILES) {
    for (const x of p.areas) {
      const k = x.name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(x);
      }
    }
  }
  return out;
}

export type Shift = 'none' | 'morning' | 'afternoon' | 'both';
/** Học sáng từ thứ Hai đến thứ Sáu, hai ngày cuối tuần nghỉ. */
export const DEFAULT_SHIFTS: Shift[] = ['morning', 'morning', 'morning', 'morning', 'morning', 'none', 'none'];

interface Span { start: string; end: string }
const span = (s: Span): [number, number] | null => {
  const lo = parseHHMM(s.start);
  const hi = parseHHMM(s.end);
  return lo !== null && hi !== null && hi > lo ? [lo, hi] : null;
};

/** Lịch học ở trường: mỗi ngày có sáng, chiều, cả hai hoặc không. Khoảng giờ sai (kết thúc không sau bắt đầu) bị bỏ qua. */
export function schoolRows(shifts: readonly Shift[], morning: Span, afternoon: Span): FixedBlockInput[] {
  const m = span(morning);
  const af = span(afternoon);
  const rows: FixedBlockInput[] = [];
  shifts.slice(0, 7).forEach((s, i) => {
    if ((s === 'morning' || s === 'both') && m) rows.push({ title: 'Học ở trường (sáng)', kind: 'school', weekday: i + 1, on_date: null, start_min: m[0], end_min: m[1] });
    if ((s === 'afternoon' || s === 'both') && af) rows.push({ title: 'Học ở trường (chiều)', kind: 'school', weekday: i + 1, on_date: null, start_min: af[0], end_min: af[1] });
  });
  return rows;
}

/** Giờ làm việc: một khung giờ cho các ngày được chọn (days[0] = thứ Hai ... days[6] = Chủ nhật). */
export function workRows(days: readonly boolean[], hours: Span): FixedBlockInput[] {
  const w = span(hours);
  if (!w) return [];
  const rows: FixedBlockInput[] = [];
  days.slice(0, 7).forEach((on, i) => {
    if (on) rows.push({ title: 'Đi làm', kind: 'work', weekday: i + 1, on_date: null, start_min: w[0], end_min: w[1] });
  });
  return rows;
}

const SOURCE_PHRASE: Record<Exclude<DriftSource, 'other'>, string> = {
  feed: 'mạng xã hội',
  video: 'video ngắn',
  game: 'game',
  chat: 'nhắn tin',
};

/** Câu "Khi ... thì ..." gợi ý cho lúc muốn lướt, dựa trên thứ người dùng chọn. Rỗng nếu chưa chọn gì. */
export function urgePlanFor(sources: readonly DriftSource[]): string {
  const names = sources.filter((s): s is Exclude<DriftSource, 'other'> => s in SOURCE_PHRASE).slice(0, 2).map((s) => SOURCE_PHRASE[s]);
  if (names.length === 0) return '';
  return `Khi mình muốn mở ${names.join(' hoặc ')} vì chán, mình sẽ uống một cốc nước rồi làm một việc nhỏ.`;
}
