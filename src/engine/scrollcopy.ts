// Chữ hiển thị của tính năng lướt vô thức. Giọng điệu: nói điều có thật từ số liệu của chính người dùng,
// không phán xét, không hù dọa, không hứa hẹn kết quả. Quét từ cấm nằm trong engine.test.ts và scroll.test.ts.
import type { DriftSource, DriftTrigger, DriftWorth, ExperimentMetric, PhoneState, UrgeOutcome } from '../types.ts';
import type { DriftInsight } from './drift.ts';
import type { ExperimentResult } from './experiments.ts';
import { spanText } from './time.ts';

export const SOURCE_LABEL: Record<DriftSource, string> = {
  feed: 'Mạng xã hội',
  video: 'Video ngắn',
  game: 'Game',
  chat: 'Nhắn tin',
  other: 'Khác',
};
export const TRIGGER_LABEL: Record<DriftTrigger, string> = {
  bored: 'Chán',
  tired: 'Mệt',
  avoid: 'Né việc đang làm',
  habit: 'Thói quen, tay tự mở',
  notice: 'Có thông báo',
  other: 'Lý do khác',
};
export const WORTH_LABEL: Record<DriftWorth, string> = {
  worth: 'Đáng',
  neutral: 'Bình thường',
  not_worth: 'Không đáng',
};
export const PHONE_LABEL: Record<PhoneState, string> = {
  other_room: 'Ở phòng khác',
  bag: 'Trong cặp, túi',
  desk: 'Úp trên bàn',
  near: 'Cạnh tay',
};
export const URGE_LABEL: Record<UrgeOutcome, string> = {
  stopped: 'Không mở nữa',
  alt: 'Làm việc khác',
  timed: 'Mở có hẹn giờ',
  needed: 'Cần dùng thật',
  opened: 'Vẫn mở',
};
export const METRIC_LABEL: Record<ExperimentMetric, string> = {
  unplanned_min: 'phút lướt không hẹn trước mỗi ngày',
  device_min: 'phút điện thoại báo mỗi ngày',
  wander_per_hour: 'lần lạc mỗi giờ học',
  done_rate: 'tỷ lệ phiên tự đánh giá là Xong',
};

const dec = (n: number): string => n.toFixed(1).replace('.', ',');
const pct = (n: number): string => `${Math.round(Math.abs(n) * 100)}%`;

/** Định dạng một giá trị theo đơn vị của chỉ số. */
export function metricValue(metric: ExperimentMetric, v: number): string {
  if (metric === 'done_rate') return `${Math.round(v * 100)}%`;
  if (metric === 'wander_per_hour') return dec(v);
  return spanText(Math.round(v));
}

export function insightCopy(i: DriftInsight): string {
  switch (i.kind) {
    case 'week_change': {
      const diff = Math.abs(i.thisWeek - i.lastWeek);
      return `7 ngày qua bạn ghi ${spanText(i.thisWeek)} lướt không hẹn trước, ${i.thisWeek < i.lastWeek ? 'ít' : 'nhiều'} hơn ${spanText(diff)} so với 7 ngày trước đó.`;
    }
    case 'trigger': {
      const head = `Lý do hay gặp nhất là "${TRIGGER_LABEL[i.trigger].toLowerCase()}" (${i.pct}% thời gian lướt đã ghi lý do).`;
      const tail: Partial<Record<DriftTrigger, string>> = {
        bored: ' Một việc nhỏ thay thế có sẵn thường hợp với lúc này.',
        tired: ' Nghỉ thật sự 10 phút không màn hình có thể hợp hơn.',
        avoid: ' Thử làm việc đang né chỉ 5 phút trước khi quyết định.',
        habit: ' Khoan đã được làm đúng cho những lúc tay tự mở.',
        notice: ' Gom thông báo vài lần mỗi ngày thay vì tắt hết là một thử nghiệm đáng làm.',
      };
      return head + (tail[i.trigger] ?? '');
    }
    case 'late':
      return `Khoảng ${i.pct}% thời gian lướt bạn ghi bắt đầu sau 21:00. Giờ này dễ làm giờ ngủ bị đẩy lùi.`;
    case 'not_worth':
      return `Khoảng ${i.pct}% thời gian lướt mà bạn đã đánh giá là không đáng. Có thể bắt đầu thay đổi từ phần này.`;
    case 'gate':
      return `Ở Khoan đã, bạn dừng lại hoặc đổi sang việc khác ${i.resisted} trên ${i.considered} lần.`;
  }
}

export function experimentCopy(r: ExperimentResult, metric: ExperimentMetric): { title: string; body: string } {
  const unitWord = (u: 'day' | 'session', n: number) => (u === 'day' ? `${n} ngày` : `${n} phiên`);
  const label = METRIC_LABEL[metric];
  if (r.state === 'waiting') {
    const m = r.missing?.phase === 'baseline' ? r.missing : null;
    return {
      title: 'Đang chờ đủ dữ liệu để đối chiếu',
      body: `${m ? `Còn thiếu ${unitWord(m.unit, m.count)} có số liệu trước khi bắt đầu. ` : ''}Cứ dùng như bình thường và ghi lại. Đến ngày ${r.startDay.slice(8)}/${r.startDay.slice(5, 7)} thì áp dụng thay đổi.`,
    };
  }
  const head = r.state === 'running' ? `Ngày ${r.dayNumber} trên ${r.dayNumber + r.daysLeft}` : 'Đã hết thời gian thử';
  if (r.verdict === 'insufficient') {
    const m = r.missing;
    return {
      title: head,
      body: m
        ? m.phase === 'baseline'
          ? `Giai đoạn đối chiếu còn thiếu ${unitWord(m.unit, m.count)} có số liệu nên chưa so sánh được.`
          : `Giai đoạn thử còn thiếu ${unitWord(m.unit, m.count)} có số liệu nên chưa so sánh được.`
        : 'Chưa đủ số liệu để so sánh.',
    };
  }
  const from = r.baseline === null ? '' : metricValue(metric, r.baseline);
  const to = r.trial === null ? '' : metricValue(metric, r.trial);
  const delta = r.change === null ? '' : metric === 'done_rate' ? `${r.change >= 0 ? '+' : '-'}${Math.round(Math.abs(r.change) * 100)} điểm` : `${r.change < 0 ? '-' : '+'}${pct(r.change)}`;
  const verdict = r.verdict === 'better' ? 'Có dấu hiệu tốt hơn' : r.verdict === 'worse' ? 'Chưa thấy cải thiện' : 'Chưa thấy khác biệt rõ';
  const parts = [`${label}: từ ${from} còn ${to} (${delta}).`];
  if (r.provisional) parts.push('Đây là kết quả tạm thời, còn thay đổi theo những ngày tới.');
  parts.push('Chỉ vài ngày nên chưa thể chắc chắn. Tuần có kiểm tra hay ngày ốm có thể làm số liệu lệch.');
  if (r.weekendSkew) parts.push('Hai giai đoạn có số ngày cuối tuần khác nhau nhiều, nên so sánh có thể bị lệch.');
  return { title: `${head}: ${verdict.toLowerCase()}`, body: parts.join(' ') };
}

export const WIND_DOWN_COPY = {
  title: 'Giờ hạ nhịp',
  body: (minutesToBed: number): string =>
    `Còn ${spanText(Math.max(1, minutesToBed))} nữa đến giờ ngủ. Viết sẵn việc cho ngày mai để đầu óc nhẹ hơn, rồi để điện thoại ở xa giường.`,
  night: 'Đã quá giờ ngủ bạn đặt. Nếu chưa buồn ngủ, chọn một việc không màn hình thay vì mở thêm một video.',
  tomorrowHint: 'Viết cụ thể, mỗi dòng một việc. Nghiên cứu trong phòng ngủ thí nghiệm cho thấy viết danh sách việc cần làm vài phút trước khi ngủ giúp ngủ nhanh hơn một chút.',
} as const;

export const RISK_COPY = {
  title: 'Giờ bạn hay lướt vô thức',
  body: (pctShare: number, from: string, to: string): string =>
    `Trong 4 tuần qua, ${pctShare}% số lần lướt không hẹn trước và số lần bấm Khoan đã của bạn rơi vào khoảng ${from} đến ${to}. Chọn trước một việc thay thế cho lúc này nếu muốn.`,
} as const;

export const GATE_COPY = {
  honest: 'Web không chặn được ứng dụng khác. Cổng này chỉ giúp bạn dừng vài giây và chọn có ý thức.',
  timed: (m: number): string => `Đã hẹn ${m} phút. Web không tự đóng ứng dụng khác, hãy đặt hẹn giờ trên điện thoại cho đúng ${m} phút.`,
  stopped: 'Đã ghi một lần dừng lại. Quay lại việc đang làm thôi.',
  needed: 'Đã ghi. Xong việc cần dùng thì quay lại.',
  opened: 'Đã ghi một lần mở. Lúc xong, ghi bao lâu ở trang Hôm nay để lần sau nhìn rõ hơn.',
  alt: 'Đã ghi. Làm xong thì quay lại.',
} as const;

export const STREAK_COPY = {
  title: 'Chuỗi không lướt',
  rule: 'Không lướt mạng xã hội và video ngắn (Facebook, TikTok, Reels, Shorts…), càng lâu càng tốt.',
  idle: 'Bấm bắt đầu để tính từ bây giờ. Nếu lỡ lướt, quay lại đây, thừa nhận và đặt lại về 0. Kỷ lục và tổng thời gian của bạn vẫn được giữ.',
  honest: 'Web không tự biết bạn có lướt hay không. Chuỗi này dựa vào việc bạn thành thật với chính mình.',
  slipTitle: 'Thừa nhận một lần lỡ',
  slipBody: (current: string, best: string): string =>
    `Chuỗi hiện tại ${current} sẽ về 0 và bắt đầu lại ngay. Kỷ lục ${best} và tổng thời gian không lướt vẫn được giữ.`,
  slipAsk: 'Bạn lướt khoảng bao lâu? (không bắt buộc, để web ghi vào số liệu tuần)',
  after: (total: string): string =>
    `Đã đặt lại. Một lần lỡ không xóa những gì bạn đã làm được: tổng cộng bạn có ${total} không lướt. Bắt đầu lại từ bây giờ.`,
  gate: (current: string): string => `Bạn đang có ${current} không lướt.`,
  gateAdmit: 'Chuỗi không lướt tính cả lần lướt có hẹn. Nếu bạn lướt, hãy thừa nhận để chuỗi đúng.',
  milestone: (label: string, left: string): string => `Mốc tiếp theo: ${label} (còn ${left}).`,
} as const;
