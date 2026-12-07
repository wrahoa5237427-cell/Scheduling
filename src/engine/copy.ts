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
  const withTasks = f.taskMin > 0 ? ` Trong đó ${spanText(f.taskMin)} dành cho các việc có hạn.` : '';
  const risks = f.taskRisks.length > 0 ? ` Có ${f.taskRisks.length} việc chưa đủ chỗ trước hạn.` : '';
  switch (f.status) {
    case 'empty':
      return {
        title: 'Chưa có gì để xếp lịch',
        body: 'Thêm việc có hạn ở mục Việc, hoặc đặt số giờ cho từng lĩnh vực ở mục Mục tiêu. Web sẽ tự xếp giờ giúp bạn.',
      };
    case 'done':
      return { title: 'Đã đủ mục tiêu tuần này', body: 'Phần còn lại của tuần là thời gian tự do.' };
    case 'ok':
      return {
        title: 'Đủ chỗ cho tuần này',
        body:
          f.goalLeftMin > 0
            ? `Còn ${spanText(f.goalLeftMin)} để đạt mục tiêu tuần, các ngày còn lại xếp được hết (đã trừ giờ ăn, nghỉ và dự phòng).${withTasks} Còn dư ${spanText(f.slackMin)} làm dự phòng.`
            : f.hasTargets
              ? `Mục tiêu giờ học tuần này đã đủ.${withTasks} Còn dư ${spanText(f.slackMin)} làm dự phòng.`
              : `Các việc của bạn đã được xếp vào lịch.${withTasks} Còn dư ${spanText(f.slackMin)} làm dự phòng.`,
      };
    case 'tight':
      return {
        title: 'Gần kín chỗ',
        body: `Còn ${spanText(f.goalLeftMin)} để đạt mục tiêu, đã xếp ${spanText(f.plannedMin)} trên ${spanText(f.capacityMin)} có thể dùng.${withTasks} Một buổi bận bất ngờ sẽ làm lệch kế hoạch, nên giữ lại ít nhất một khoảng trống.`,
      };
    default: {
      if (f.gapMin <= 0) {
        return {
          title: 'Có việc chưa đủ chỗ trước hạn',
          body: `Những việc dưới đây không còn khe trống đủ dài trước hạn.${risks} Bạn có thể dời hạn, giảm ước lượng, hoặc làm một phần trước.`,
        };
      }
      const hint =
        f.daysLeft === 0
          ? ' Tuần này không còn ngày nào để xếp. Mục tiêu tuần sau được tính lại từ đầu, bạn không cần cố bù.'
          : f.daysLeft <= 2
            ? ' Tuần này chỉ còn ít ngày nên khó đủ. Không sao, mục tiêu tuần sau được tính lại từ đầu, bạn không cần cố bù.'
            : ' Bạn có thể giảm mục tiêu, mở thêm khung giờ, hoặc dùng nhiều hơn các ngày nghỉ.';
      return {
        title: 'Tuần này chưa đủ chỗ cho mọi mục tiêu',
        body: `Còn ${spanText(f.goalLeftMin)} để đạt mục tiêu tuần. Các ngày còn lại xếp được khoảng ${spanText(f.achievableMin)} (đã trừ giờ ăn, nghỉ, đi lại và phần dự phòng). Thiếu ${spanText(f.gapMin)}.${hint}${risks}`,
      };
    }
  }
}

/** Một dòng giải thích cho việc không đủ chỗ trước hạn. `dueText` là hạn đã định dạng, ví dụ "thứ Sáu 05/12". */
export function taskRiskCopy(r: { title: string; missingMin: number; overdue: boolean }, dueText: string): string {
  return r.overdue
    ? `${r.title}: đã qua hạn, còn thiếu ${spanText(r.missingMin)} chưa có chỗ.`
    : `${r.title}: thiếu ${spanText(r.missingMin)} trước hạn ${dueText}.`;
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
