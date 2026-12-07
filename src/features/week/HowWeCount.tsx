import { spanText } from '../../engine/time';
import type { Prefs } from '../../types';

/** Trả lời câu hỏi "web tính giờ học kiểu gì": nói thẳng đã trừ những gì và xếp theo thứ tự nào. */
export function HowWeCount({ prefs }: { prefs: Prefs }) {
  return (
    <details className="how">
      <summary>Web tính giờ học thế nào?</summary>
      <ul>
        <li>
          Chỉ tính khoảng trống thật. Web trừ lịch cố định, {prefs.transition_min} phút chuẩn bị và đi lại trước mỗi buổi học, giờ ăn trưa, ăn
          tối, giờ về nhà nghỉ và giờ ngủ. Những giờ này không bao giờ bị xếp học.
        </li>
        <li>
          Mỗi ngày chỉ xếp tối đa {100 - prefs.buffer_pct}% khung trống ({prefs.buffer_pct}% để dự phòng) và không quá {spanText(prefs.day_cap_min)}.
          Ngày nghỉ không xếp gì.
        </li>
        <li>
          Việc có hạn được xếp trước, việc gần hạn nhất đứng đầu. Việc dài được chia nhỏ và rải đều tới hạn. Chỗ còn lại dành cho mục tiêu giờ học
          của từng môn.
        </li>
        <li>Cuối tuần mà mục tiêu chưa đủ cũng không sao: mục tiêu tuần sau được tính lại từ đầu.</li>
      </ul>
      <p className="hint">Bạn chỉnh giờ ăn, giờ nghỉ ở Cài đặt, mục Giờ sinh hoạt.</p>
    </details>
  );
}
