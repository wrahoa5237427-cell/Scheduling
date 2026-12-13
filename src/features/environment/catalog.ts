import type { ExperimentMetric } from '../../types';

/**
 * Danh sách thay đổi môi trường và mức bằng chứng. Mô tả mức bằng chứng cố tình thận trọng:
 * có thay đổi mạnh, có thay đổi gần như chưa được kiểm chứng. Nguồn và cách đọc nằm trong ENGINE.md mục 11.
 */
export type EvidenceLevel = 'fair' | 'moderate' | 'indirect' | 'mixed' | 'none';

export const EVIDENCE_LABEL: Record<EvidenceLevel, string> = {
  fair: 'Bằng chứng khá',
  moderate: 'Bằng chứng vừa',
  indirect: 'Bằng chứng gián tiếp',
  mixed: 'Bằng chứng lẫn lộn',
  none: 'Chưa có bằng chứng trực tiếp',
};

export interface EnvItem {
  id: string;
  title: string;
  why: string;
  evidence: EvidenceLevel;
  /** null: không thử nghiệm được bằng số liệu web có (chỉ là việc làm một lần). */
  metric: ExperimentMetric | null;
  ios: string[];
  android: string[];
  /** Hiện thêm khối đường dẫn Khoan đã. */
  gate?: boolean;
}

export const ENV_ITEMS: readonly EnvItem[] = [
  {
    id: 'gate',
    title: 'Dừng vài giây trước khi mở ứng dụng hay lướt',
    why: 'Một thử nghiệm ngoài đời thật với 280 người trong 6 tuần cho thấy khoảng chờ ngắn trước khi mở ứng dụng, kèm lựa chọn bỏ qua ngay, làm số lần mở thật giảm 57%. Riêng lời nhắc bắt suy nghĩ thì không thấy tác dụng, và phần thực địa không có nhóm đối chứng ngẫu nhiên. Đó là nghiên cứu về một ứng dụng khác. Trang Khoan đã của web chưa được kiểm chứng riêng, và có nghiên cứu ghi nhận mức dùng có thể tăng lại nhanh khi tạm ngưng. Vì vậy hãy thử trên chính bạn.',
    evidence: 'moderate',
    metric: 'unplanned_min',
    ios: [
      'Mở Phím tắt (Shortcuts), chọn Tự động hóa, rồi Tạo tự động hóa cá nhân và chọn Ứng dụng.',
      'Chọn ứng dụng hay làm bạn lướt, chọn Đã mở.',
      'Thêm hành động Mở URL và dán đường dẫn bên dưới. Tắt Hỏi trước khi chạy để cổng hiện ngay.',
      'Giới hạn của iOS: nếu bạn chọn tiếp tục rồi mở lại ứng dụng, tự động hóa chạy lại. Trang Khoan đã nhớ lựa chọn trong số phút bạn đã hẹn và cho qua ngay.',
    ],
    android: [
      'Dùng một ứng dụng tự động hóa (ví dụ MacroDroid hoặc Tasker): kích hoạt khi một ứng dụng được mở, hành động là mở đường dẫn bên dưới.',
      'Cách làm khác nhau theo hãng máy. Nếu rắc rối, thêm đường dẫn vào màn hình chính rồi đặt nó ở chỗ ứng dụng lướt từng nằm.',
    ],
    gate: true,
  },
  {
    id: 'home_screen',
    title: 'Dời ứng dụng hay lướt khỏi màn hình chính',
    why: 'Thêm vài bước trước khi mở nằm trong nhóm "đổi môi trường để bớt tự động". Tôi chưa thấy thử nghiệm riêng cho việc dời biểu tượng, nên đây là việc đáng thử chứ chưa phải việc chắc có tác dụng.',
    evidence: 'indirect',
    metric: 'unplanned_min',
    ios: ['Nhấn giữ biểu tượng, chọn Gỡ khỏi Màn hình chính. Ứng dụng vẫn còn trong Thư viện ứng dụng.'],
    android: ['Nhấn giữ biểu tượng, chọn Xóa khỏi màn hình chính, hoặc kéo vào một thư mục ở trang cuối.'],
  },
  {
    id: 'grayscale',
    title: 'Chuyển màn hình sang đen trắng',
    why: 'Các thử nghiệm đối chứng cho thấy thời gian dùng điện thoại giảm khoảng vài chục phút mỗi ngày, nhưng số lần mở khóa gần như không đổi. Hiệu quả khác nhau giữa các nghiên cứu và nhiều người khó giữ lâu.',
    evidence: 'moderate',
    metric: 'device_min',
    ios: ['Cài đặt, Trợ năng, Màn hình và Cỡ chữ, Bộ lọc màu, bật rồi chọn Thang xám.'],
    android: ['Cài đặt, Trợ năng, mục màu sắc hoặc Thang xám. Tên và vị trí khác nhau theo hãng máy.'],
  },
  {
    id: 'batch_notif',
    title: 'Gom thông báo vài lần mỗi ngày, đừng tắt hết',
    why: 'Một thử nghiệm ngẫu nhiên với 237 người: nhận thông báo gom 3 lần mỗi ngày giúp thấy tập trung và chủ động hơn. Gom mỗi giờ ít lợi ích hơn, còn tắt hẳn thì lo bỏ sót và lo âu tăng.',
    evidence: 'fair',
    metric: 'wander_per_hour',
    ios: ['Cài đặt, Thông báo, Tóm tắt theo lịch. Bật, chọn 3 mốc giờ và chọn các ứng dụng đưa vào tóm tắt.'],
    android: ['Không phải máy nào cũng có công cụ gom sẵn. Có thể đặt Không làm phiền theo lịch và tự xem thông báo ở 3 mốc giờ.'],
  },
  {
    id: 'dnd_study',
    title: 'Bật Không làm phiền trong giờ học',
    why: 'Suy ra từ nghiên cứu về thông báo, chưa có thử nghiệm riêng cho giờ học. Cho cuộc gọi và người thân đi qua để đỡ lo bỏ sót việc gấp.',
    evidence: 'indirect',
    metric: 'wander_per_hour',
    ios: ['Mở Trung tâm điều khiển, chọn Tập trung, bật Không làm phiền. Hoặc Cài đặt, Tập trung, tạo chế độ Học tập và chọn người được phép.'],
    android: ['Cài đặt, Âm thanh, Không làm phiền, đặt theo lịch giờ học và chọn người được phép.'],
  },
  {
    id: 'phone_away',
    title: 'Để điện thoại ở phòng khác khi học',
    why: 'Ý tưởng "chỉ cần điện thoại nằm trên bàn là giảm trí nhớ làm việc" gây tranh cãi: nhiều lần lặp lại thí nghiệm và phân tích tổng hợp gần đây không thấy tác động rõ. Vì vậy đừng coi đây là điều chắc chắn. Thử và xem số liệu của bạn nói gì.',
    evidence: 'mixed',
    metric: 'wander_per_hour',
    ios: ['Đặt điện thoại ở phòng khác hoặc trong cặp trước khi bấm bắt đầu, rồi chọn vị trí ở màn hình Focus.'],
    android: ['Đặt điện thoại ở phòng khác hoặc trong cặp trước khi bấm bắt đầu, rồi chọn vị trí ở màn hình Focus.'],
  },
  {
    id: 'time_limit',
    title: 'Hẹn giờ cho 1 đến 2 ứng dụng hay lướt nhất',
    why: 'Trong một thử nghiệm 112 người, tự đặt giới hạn thời gian giúp giảm ít hơn và chậm hơn so với đổi sang đen trắng. Bốn thí nghiệm năm 2026 (873 người trẻ) thấy bảo người ta giữ mạng xã hội dưới 30 hoặc 60 phút mỗi ngày không cải thiện tinh thần, vì khoảng 95% không giữ nổi mốc đó. Các tác giả gợi ý giảm theo tỷ lệ 10 đến 20% so với mức đang dùng, cách này chưa được thử. Nếu thử, hãy hẹn giờ cho 1 đến 2 ứng dụng gây mất thời gian nhất, đặt mốc cao hơn mức bạn đang dùng một chút rồi hạ dần.',
    evidence: 'mixed',
    metric: 'device_min',
    ios: ['Cài đặt, Thời gian sử dụng, Giới hạn ứng dụng, thêm giới hạn cho ứng dụng bạn chọn.'],
    android: ['Cài đặt, Digital Wellbeing, Bộ hẹn giờ ứng dụng.'],
  },
  {
    id: 'morning',
    title: '30 phút đầu sau khi thức dậy chưa lướt',
    why: 'Lời khuyên rất phổ biến, nhưng tôi chưa tìm thấy thử nghiệm đối chứng riêng cho việc này. Hãy xem nó có hợp với bạn không.',
    evidence: 'none',
    metric: 'unplanned_min',
    ios: ['Sạc điện thoại ngoài tầm với từ giường, dùng đồng hồ báo thức riêng nếu có.'],
    android: ['Sạc điện thoại ngoài tầm với từ giường, dùng đồng hồ báo thức riêng nếu có.'],
  },
  {
    id: 'bed_charge',
    title: 'Sạc điện thoại ở chỗ không với tới từ giường',
    why: 'Giúp bớt lướt lúc nằm. Web không đo giấc ngủ nên không có thử nghiệm bằng số liệu cho mục này, đây chỉ là việc làm một lần.',
    evidence: 'indirect',
    metric: null,
    ios: ['Đặt ổ sạc ở bàn học hoặc phòng khác.'],
    android: ['Đặt ổ sạc ở bàn học hoặc phòng khác.'],
  },
  {
    id: 'todo_night',
    title: 'Viết việc cho ngày mai trước khi ngủ',
    why: 'Một thí nghiệm trong phòng ngủ thí nghiệm với 57 người trẻ cho thấy viết danh sách việc cần làm vài phút trước khi ngủ giúp ngủ nhanh hơn một chút. Mẫu nhỏ, nhưng chi phí chỉ vài phút. Trang Hôm nay có sẵn ô này ở phần Xong cho hôm nay.',
    evidence: 'fair',
    metric: null,
    ios: ['Trong Hôm nay, bấm Xong cho hôm nay và viết mỗi dòng một việc cho ngày mai.'],
    android: ['Trong Hôm nay, bấm Xong cho hôm nay và viết mỗi dòng một việc cho ngày mai.'],
  },
];

export const itemById = (id: string): EnvItem | undefined => ENV_ITEMS.find((i) => i.id === id);
export const itemTitle = (id: string): string => itemById(id)?.title ?? 'Thử nghiệm của bạn';

/** Ứng dụng hay gặp, dùng để sinh sẵn đường dẫn dán vào Phím tắt. */
export const GATE_APPS = ['TikTok', 'Facebook', 'Instagram', 'YouTube'] as const;
