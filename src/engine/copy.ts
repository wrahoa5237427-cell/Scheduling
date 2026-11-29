import type { Feasibility } from './feasibility.ts';
import type { Forecast } from './forecast.ts';
import type { Deadline, ReturnNotice } from './today.ts';
import { fmtMin, spanText } from './time.ts';
import { parseISODate } from '../lib/dates.ts';

/** Từ không được xuất hiện trong chữ hiển thị: tạo áy náy hoặc gán nhãn người học. */
export const BANNED_WORDS = [
  'chuỗi ngày',
  'mất chuỗi',
  'trễ',
  'thất bại',
  'lười',
  'bỏ lỡ',
  'tệ hại',
  'kém cỏi',
  'mất tập trung',
  'phạt',
];

export function feasibilityCopy(f: Feasibility): { title: string; body: string } {
  switch (f.status) {
    case 'empty':
      return {
        title: 'Chưa có mục tiêu tuần',
        body: 'Đặt số giờ cho từng lĩnh vực ở mục Mục tiêu để biết tuần này có đủ chỗ hay không.',
      };
    case 'done':
      return { title: 'Đã đủ mục tiêu tuần này', body: 'Phần còn lại của tuần là thời gian tự do.' };
    case 'ok':
      return {
        title: 'Đủ chỗ cho mục tiêu tuần này',
        body: `Cần ${spanText(f.needMin)}, đã xếp ${spanText(f.plannedMin)}. Còn dư ${spanText(f.slackMin)} làm dự phòng.`,
      };
    case 'tight':
      return {
        title: 'Gần kín chỗ',
        body: `Cần ${spanText(f.needMin)}, đã xếp ${spanText(f.plannedMin)} trên ${spanText(f.capacityMin)} có thể dùng. Một buổi bận bất ngờ sẽ làm lệch kế hoạch, nên giữ lại ít nhất một khoảng trống.`,
      };
    default:
      return {
        title: 'Chưa đủ chỗ cho mục tiêu tuần này',
        body: `Cần ${spanText(f.needMin)} nhưng chỉ xếp được ${spanText(f.plannedMin)}. Thiếu ${spanText(f.gapMin)}. Bạn có thể giảm mục tiêu, mở thêm khung giờ, hoặc dùng nhiều hơn các ngày nghỉ.`,
      };
  }
}

export function returnCopy(n: ReturnNotice): { title: string; body: string } {
  const waiting =
    n.openTasks === 0
      ? 'Hiện chưa có việc nào đang chờ.'
      : n.overdueTasks > 0
        ? `Có ${n.openTasks} việc đang chờ, trong đó ${n.overdueTasks} việc đã qua hạn.`
        : `Có ${n.openTasks} việc đang chờ.`;
  const spread =
    n.openTasks > 0 && n.spreadDays > 1
      ? ` Việc đang chờ khoảng ${spanText(n.backlogMin)} sẽ được trải trong ${n.spreadDays} ngày, mỗi ngày tối đa ${spanText(n.perDayMin)}.`
      : '';
  return {
    title: `Chào mừng quay lại sau ${n.days} ngày`,
    body: `${waiting} Hôm nay chỉ cần bắt đầu với ${n.stepMin} phút.${spread}`,
  };
}

export function deadlineCopy(d: Deadline): string {
  const what = d.title.trim() ? d.title.trim().toLowerCase() : 'việc cố định';
  if (d.minutesLeft <= 0) return `Đã đến giờ chuẩn bị cho ${what} (${fmtMin(d.startMin)}).`;
  return `Còn ${spanText(d.minutesLeft)} đến giờ chuẩn bị cho ${what}, bắt đầu lúc ${fmtMin(d.startMin)}.`;
}

function dm(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function forecastCopy(f: Forecast): string {
  if (f.state === 'done') return 'Đã đủ mục tiêu.';
  if (f.state === 'insufficient') {
    return `Cần ít nhất ${f.needed} ngày có học trong 14 ngày gần đây để dự báo (hiện có ${f.studyDays}).`;
  }
  if (f.capped) return 'Với nhịp hiện tại, mục tiêu này sẽ cần hơn một năm. Thử giảm phần việc hoặc tăng số ngày học.';
  return `Với nhịp hiện tại: nhanh nhất ${dm(f.fastest)}, nhiều khả năng quanh ${dm(f.likely)}, chậm nhất ${dm(f.slowest)}.`;
}

export const REST_DAY_COPY = 'Hôm nay là ngày nghỉ. Nghỉ có chủ đích cũng là một phần của kế hoạch.';
export const CLOSED_DAY_COPY = 'Hôm nay đã xong. Những việc còn lại sẽ chờ đến mai.';
