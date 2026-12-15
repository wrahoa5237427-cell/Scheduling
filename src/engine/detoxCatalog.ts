import type { DetoxLevel, DetoxTier } from '../types.ts';

/**
 * Dữ liệu thuần của Trại cai nghiện: nguồn, nhiệm vụ theo cấp, mức hỗ trợ. Không có React ở đây để test được.
 *
 * Mọi số liệu trong `finding`, `why`, `caveat` đã được đối chiếu với bài gốc, tóm tắt gốc của tạp chí hoặc trang của
 * nhóm tác giả trong tháng 12/2026 (xem docs/ENGINE.md, mục Trại cai nghiện). Chỗ nào chỉ đọc được qua bài tường thuật
 * thì ghi rõ ở `finding`. Không thêm số liệu từ trí nhớ.
 */

export type Evidence = 'strong' | 'medium' | 'indirect' | 'unclear';

export const EVIDENCE_LABEL: Record<Evidence, string> = {
  strong: 'Mạnh',
  medium: 'Vừa',
  indirect: 'Gián tiếp',
  unclear: 'Chưa rõ',
};

export const EVIDENCE_MEANING: Record<Evidence, string> = {
  strong: 'Nhiều nghiên cứu nhất quán, hoặc phân tích gộp.',
  medium: 'Một thử nghiệm có đối chứng hoặc một nghiên cứu lớn.',
  indirect: 'Suy ra từ nghiên cứu liên quan, chưa thử đúng việc này.',
  unclear: 'Kết quả còn tranh cãi, hoặc mới chỉ có tương quan.',
};

export interface Source {
  cite: string;
  url: string;
  /** Điều nguồn này cho thấy, viết lại bằng lời của báo cáo (không trích nguyên văn). */
  finding: string;
}

export const SOURCES: Readonly<Record<string, Source>> = {
  kushlev2016: {
    cite: 'Kushlev, Proulx và Dunn (2016), Hội nghị CHI',
    url: 'https://news.virginia.edu/node/213646',
    finding:
      '221 sinh viên, mỗi người một tuần bật thông báo và để máy trong tầm tay, một tuần tắt thông báo và để máy xa. Tuần bật thông báo, họ tự báo cáo khó tập trung và bồn chồn nhiều hơn. Đó là triệu chứng tự báo cáo, không phải chẩn đoán ADHD.',
  },
  stothart2015: {
    cite: 'Stothart, Mitchum và Yehnert (2015), Journal of Experimental Psychology: Human Perception and Performance',
    url: 'https://www.psychologicalscience.org/news/motr/youre-distracted-even-when-you-ignore-that-text.html',
    finding:
      '166 sinh viên làm bài đòi hỏi chú ý bền. Chỉ nhận một cuộc gọi hay tin nhắn mà không chạm vào máy cũng làm số lỗi tăng, mức tương đương lúc đang dùng điện thoại.',
  },
  fitz2019: {
    cite: 'Fitz và cộng sự (2019), Computers in Human Behavior, tập 101',
    url: 'https://scholars.duke.edu/display/pub1402953',
    finding:
      'Thử nghiệm ngẫu nhiên 237 người, 2 tuần. Nhận thông báo gom 3 lần mỗi ngày: tập trung, năng suất, tâm trạng và cảm giác làm chủ điện thoại tốt hơn, bớt căng thẳng. Gom mỗi giờ ít lợi ích hơn. Tắt hẳn thông báo thì lo âu và nỗi sợ bỏ sót tin tăng.',
  },
  carter2016: {
    cite: 'Carter và cộng sự (2016), JAMA Pediatrics, 170(12)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5380441',
    finding:
      'Phân tích gộp 20 nghiên cứu cắt ngang, 125.198 trẻ em và thanh thiếu niên. Dùng thiết bị lúc đi ngủ đi cùng ngủ thiếu giờ (tỷ số chênh khoảng 2,2) và ngủ kém chất lượng. Chỉ cần có thiết bị trong phòng ngủ, dù không dùng, cũng đi cùng ngủ thiếu giờ (tỷ số chênh khoảng 1,8).',
  },
  gruning2023: {
    cite: 'Grüning, Riedel và Lorenz-Spreen (2023), PNAS, 120(8)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9974409',
    finding:
      'Thử nghiệm thực địa 280 người trong 6 tuần với app làm chậm việc mở app (one sec): số lần thật sự mở app mục tiêu giảm 57% sau 6 tuần. Thí nghiệm trực tuyến 500 người cho thấy tính năng hiệu quả nhất là cho phép bỏ qua ngay; lời nhắc bắt suy nghĩ đứng riêng thì không thấy tác dụng. Phần thực địa không có nhóm đối chứng ngẫu nhiên.',
  },
  gollwitzer2006: {
    cite: 'Gollwitzer và Sheeran (2006), Advances in Experimental Social Psychology, 38',
    url: 'https://www.socmot.uni-konstanz.de/publications/implementation-intentions-and-goal-achievement-meta-analysis-effects-and-processes',
    finding:
      'Phân tích gộp 94 thử nghiệm độc lập với hơn 8.000 người: kế hoạch dạng "nếu … thì …" giúp đạt mục tiêu hơn hẳn chỉ đặt mục tiêu, hiệu ứng vừa đến lớn (d khoảng 0,65).',
  },
  zimmermann2023: {
    cite: 'Zimmermann và Sobolev (2023), Cyberpsychology, Behavior, and Social Networking, 26(1)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/36577008/',
    finding:
      'Thử nghiệm thực địa đăng ký trước, 112 người. Đổi màn hình sang đen trắng làm thời gian màn hình đo bằng máy giảm ngay và rõ so với nhóm đối chứng; tự hẹn giới hạn thời gian giảm ít hơn và chậm hơn. Không thấy tác động tức thì lên sức khỏe tinh thần hay kết quả học tập.',
  },
  vanessen2023: {
    cite: 'van Essen và Van Ouytsel (2023), Telematics and Informatics Reports, 11',
    url: 'https://doi.org/10.1016/j.teler.2023.100087',
    finding:
      'Khảo sát cắt ngang 2.483 thiếu niên ở Bỉ (tuổi trung bình 13,5). Dùng điện thoại quá mức có liên hệ với việc giữ chuỗi Snapchat; các liên hệ khác về số người và số ngày giữ chuỗi đều yếu. Không có thử nghiệm.',
  },
  nguyen2025: {
    cite: 'Nguyen và cộng sự (2025), Psychological Bulletin, 151(9)',
    url: 'https://ifp.nyu.edu/2025/journal-article-abstracts/bul0000498/',
    finding:
      'Phân tích gộp 71 nghiên cứu, 98.299 người. Dùng video ngắn nhiều đi cùng nhận thức kém hơn (r = −0,34), rõ nhất ở chú ý (−0,38) và kiểm soát xung động (−0,41), và sức khỏe tinh thần kém hơn ở mức yếu (−0,21). Liên hệ có ở cả người trẻ lẫn người lớn.',
  },
  reason2025: {
    cite: 'Reason (31/12/2025), phân tích về nghiên cứu của Nguyen và cộng sự',
    url: 'https://reason.com/2025/12/31/study-short-form-video-isnt-rotting-your-brain',
    finding:
      'Bài phản biện: phần lớn nghiên cứu trong phân tích gộp là khảo sát cắt ngang nên không chứng minh được video ngắn gây ra điều đó, và tổng thời gian xem liên hệ yếu hơn nhiều so với kiểu dùng khó kiềm chế (r khoảng −0,2 so với khoảng −0,37 cho nhận thức). Các con số này lấy từ bài tường thuật, chưa đối chiếu toàn văn vì tạp chí không cho truy cập tự động.',
  },
  tam2024: {
    cite: 'Tam và Inzlicht (2024), Journal of Experimental Psychology: General, 153(10)',
    url: 'https://www.apa.org/news/press/releases/2024/08/online-videos-boredom',
    finding:
      'Bảy thí nghiệm, 1.223 người (sáu thí nghiệm đăng ký trước). Người ta chuyển video để đỡ chán, nhưng chuyển qua lại (hoặc tua) làm chán hơn, kém hài lòng và thấy ít ý nghĩa hơn so với xem trọn một video. Mỗi lần thử khoảng 10 phút, nhiều người tham gia là sinh viên.',
  },
  bradley2026: {
    cite: 'Bradley và cộng sự (2026), Clinical Psychological Science (đăng trực tuyến 22/11/2026)',
    url: 'https://journals.sagepub.com/doi/10.1177/21677026261466634',
    finding:
      'Bốn thí nghiệm đăng ký trước, 873 người trẻ. Bảo người ta giữ mạng xã hội dưới 30 hoặc 60 phút mỗi ngày trong 3 tuần không cải thiện sức khỏe tinh thần so với dùng như thường, vì khoảng 95% không giữ nổi mốc đó (chỉ 1,7% giữ đủ 21 ngày ở mốc 60 phút, kể cả khi có nhắc hằng ngày). Các tác giả gợi ý giảm theo tỷ lệ 10 đến 20% so với mức đang dùng có thể dễ giữ hơn, và chưa thử.',
  },
  hunt2018: {
    cite: 'Hunt và cộng sự (2018), Journal of Social and Clinical Psychology, 37(10)',
    url: 'https://www.sciencedaily.com/releases/2018/11/181108164316.htm',
    finding:
      '143 sinh viên, 3 tuần. Nhóm giới hạn Facebook, Instagram, Snapchat mỗi app 10 phút mỗi ngày giảm cô đơn và trầm cảm so với nhóm đối chứng; tác dụng lên trầm cảm chỉ thấy ở người vốn trầm cảm cao. Nghiên cứu năm 2026 ở trên không lặp lại được kết quả này.',
  },
  lambert2022: {
    cite: 'Lambert và cộng sự (2022), Cyberpsychology, Behavior, and Social Networking',
    url: 'https://doi.org/10.1089/cyber.2021.0324',
    finding:
      'Thử nghiệm ngẫu nhiên 154 người lớn. Nghỉ Facebook, Twitter, Instagram, TikTok một tuần cải thiện sức khỏe tinh thần, giảm trầm cảm và lo âu so với nhóm dùng như thường. Chỉ theo dõi 1 tuần, người lớn không có bệnh lý.',
  },
  allcott2020: {
    cite: 'Allcott, Braghieri, Eichmeyer và Gentzkow (2020), American Economic Review, 110(3)',
    url: 'https://doi.org/10.1257/aer.20190658',
    finding:
      'Thử nghiệm ngẫu nhiên 2.743 người dùng Facebook ở Mỹ, nghỉ 4 tuần trước bầu cử giữa kỳ 2018. Thời gian trực tuyến giảm, hoạt động ngoài đời tăng, cảm giác hạnh phúc tăng nhẹ, mức dùng Facebook sau thí nghiệm giảm bền; đổi lại hiểu biết về tin tức giảm.',
  },
  plackett2023: {
    cite: 'Plackett và cộng sự (2023), Journal of Medical Internet Research, 25',
    url: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10457695/',
    finding:
      'Tổng quan hệ thống 23 nghiên cứu can thiệp giảm mạng xã hội: 9 nghiên cứu cải thiện sức khỏe tinh thần, 7 nghiên cứu cho kết quả lẫn lộn, phần còn lại không thấy tác dụng. Trầm cảm là chỉ số hay cải thiện nhất.',
  },
  castelo2025: {
    cite: 'Castelo và cộng sự (2025), PNAS Nexus, 4(2)',
    url: 'https://academic.oup.com/pnasnexus/article/4/2/pgaf017/8016017',
    finding:
      'Thử nghiệm ngẫu nhiên đối chứng chéo 467 người lớn: chặn internet trên điện thoại hai tuần (vẫn gọi, nhắn tin thường, dùng máy tính) giảm thời gian dùng điện thoại từ khoảng 314 xuống 161 phút mỗi ngày và cải thiện khả năng duy trì chú ý, sức khỏe tinh thần, cảm giác hạnh phúc. Chỉ 119 người (25,5%) giữ được việc chặn đủ ngày, và người hoàn thành vốn khỏe hơn lúc đầu.',
  },
  lally2010: {
    cite: 'Lally và cộng sự (2010), European Journal of Social Psychology, 40(6)',
    url: 'https://core.ac.uk/download/70653523.pdf',
    finding:
      '96 người theo dõi một thói quen mới trong 84 ngày: thời gian để thói quen thành tự động trung bình khoảng 66 ngày, dao động từ 18 đến 254 ngày. Lỡ một lần không ảnh hưởng đáng kể tới quá trình này.',
  },
  ebster2026: {
    cite: 'Ebster và cộng sự (2026), European Child & Adolescent Psychiatry, 35',
    url: 'https://link.springer.com/article/10.1007/s00787-026-03083-7',
    finding:
      'Tổng quan hệ thống ở người từ 25 tuổi trở xuống. Dùng video ngắn nặng, thường từ khoảng 4 giờ mỗi ngày, và dùng không có khuôn khổ đi cùng khó khăn về chú ý và cảm xúc; môi trường hỗ trợ và thói quen dùng có nề nếp là yếu tố bảo vệ. Bằng chứng còn sơ bộ.',
  },
  cleveland: {
    cite: 'Cleveland Clinic, bài "Dopamine detoxes don\'t work" (Susan Albers, PsyD)',
    url: 'https://health.clevelandclinic.org/dopamine-detox',
    finding:
      'Không có chuyện "xả dopamine" theo nghĩa đen: cơ thể cần dopamine để vận động, ngủ, có động lực. Ý tưởng gốc của Cameron Sepah (2019) là một kỹ thuật dựa trên liệu pháp nhận thức hành vi nhằm giảm hành vi bốc đồng, tên gọi chỉ là cách nói.',
  },
  harvard2020: {
    cite: 'Harvard Health Blog (2020), "Dopamine fasting: misunderstanding science spawns a maladaptive fad"',
    url: 'https://www.health.harvard.edu/blog/dopamine-fasting-misunderstanding-science-spawns-a-maladaptive-fad-2020022618917',
    finding: 'Cùng kết luận: "nhịn dopamine" không có nghĩa khoa học, phần có giá trị là giảm các hành vi bốc đồng được củng cố.',
  },
};

// ---------------------------------------------------------------- nhiệm vụ

export type TaskKind = 'setup' | 'daily';

export interface DetoxTask {
  id: string;
  level: DetoxLevel;
  /** setup: làm một lần rồi giữ nguyên. daily: phải làm mỗi ngày. */
  kind: TaskKind;
  title: string;
  how: string;
  why: string;
  caveat: string;
  evidence: Evidence;
  sources: readonly string[];
  /** Web tự tính từ dữ liệu có sẵn, người dùng không phải tích. */
  auto?: 'urge_today';
  /** Mã mục trong Dọn môi trường có hướng dẫn từng bước cho iPhone và Android. */
  envId?: string;
  /** Hiện lời nhắc người lớn đồng hành (dưới 16 tuổi nên làm cùng người lớn). */
  needsAdult?: boolean;
  /** Phần phản biện, hiện ở mục "Điều còn tranh cãi". */
  counter?: string;
  counterSources?: readonly string[];
}

export const LEVEL_NAME: Record<DetoxLevel, string> = {
  1: 'Dọn nhẹ',
  2: 'Thêm ma sát',
  3: 'Cắt nguồn kích thích chính',
  4: 'Nghỉ hẳn có kế hoạch',
};

export const LEVEL_SHORT: Record<DetoxLevel, string> = { 1: 'Dọn nhẹ', 2: 'Ma sát', 3: 'Cắt nguồn', 4: 'Nghỉ hẳn' };

export const LEVEL_BLURB: Record<DetoxLevel, string> = {
  1: 'Không phải bỏ app nào. Chỉ chỉnh lại thông báo, giấc ngủ và vài giây chờ.',
  2: 'Làm việc mở app lướt trở nên hơi mất công, để tay bớt tự động.',
  3: 'Bớt hẳn thứ kéo bạn vuốt nhiều nhất. Vẫn giữ app nhắn tin và YouTube xem video dài.',
  4: 'Nghỉ trọn một tuần, có việc thay thế. Chỉ khi bạn thật sự sẵn sàng.',
};

export const TASKS: readonly DetoxTask[] = [
  // ---------------------------------------------------------------- cấp 1
  {
    id: 'notif_batch',
    level: 1,
    kind: 'setup',
    title: 'Tắt thông báo của app lướt, gom phần còn lại vào 3 lần mỗi ngày',
    how: 'Tắt thông báo của Facebook, Instagram, TikTok và game. Giữ cuộc gọi và tin nhắn của người thân. Các tin còn lại xem vào 3 mốc cố định, ví dụ 9 giờ, 15 giờ và 21 giờ.',
    why: 'Chỉ nhận một thông báo, chưa cần mở, cũng làm số lỗi trong bài đòi hỏi chú ý tăng. Trong thử nghiệm ngẫu nhiên 237 người, nhận thông báo gom 3 lần mỗi ngày giúp tập trung và làm chủ điện thoại hơn. Tắt hẳn mọi thông báo thì lo âu và nỗi sợ bỏ sót tin lại tăng, vì vậy bước này là tắt app lướt và gom phần còn lại, không phải tắt hết.',
    caveat: 'Các nghiên cứu theo dõi 1 đến 2 tuần, trên sinh viên hoặc người dùng Android ở Ấn Độ, chủ yếu bằng tự báo cáo.',
    evidence: 'medium',
    sources: ['kushlev2016', 'stothart2015', 'fitz2019'],
    envId: 'batch_notif',
  },
  {
    id: 'bed_charge',
    level: 1,
    kind: 'daily',
    title: 'Sạc điện thoại ngoài phòng ngủ',
    how: 'Tối nay đặt ổ sạc ở phòng khách hoặc xa giường. Cần báo thức thì dùng đồng hồ riêng. Tích khi bạn đã làm trong ngày.',
    why: 'Phân tích gộp 20 nghiên cứu với 125.198 trẻ em và thanh thiếu niên cho thấy dùng thiết bị lúc đi ngủ đi cùng ngủ thiếu giờ (tỷ số chênh khoảng 2,2). Chỉ cần có thiết bị trong phòng ngủ, dù không dùng, cũng đi cùng ngủ thiếu giờ (khoảng 1,8).',
    caveat: 'Cả 20 nghiên cứu đều là cắt ngang nên chỉ cho thấy mối liên hệ. Chưa có thử nghiệm kiểm tra việc đưa điện thoại ra khỏi phòng ngủ.',
    evidence: 'indirect',
    sources: ['carter2016'],
    envId: 'bed_charge',
  },
  {
    id: 'pause_daily',
    level: 1,
    kind: 'daily',
    title: 'Bấm Khoan đã mỗi lần tay tự tìm tới app lướt',
    how: 'Khi thấy mình sắp mở app lướt mà chưa biết để làm gì, mở trang Khoan đã và chờ vài giây rồi mới quyết định. Hôm nay chỉ cần làm một lần là tính đạt. Web tự ghi nhận từ nút Khoan đã.',
    why: 'Trong thử nghiệm thực địa 280 người, một khoảng chờ ngắn trước khi mở app làm số lần mở thật giảm 57% sau 6 tuần. Phần hiệu quả nhất là được bỏ qua ngay ("thôi, không mở nữa"); riêng lời nhắc bắt suy nghĩ thì không thấy tác dụng.',
    caveat: 'Đó là nghiên cứu về app one sec. Trang Khoan đã của web này chưa được thử nghiệm riêng, và phần thực địa không có nhóm đối chứng ngẫu nhiên.',
    evidence: 'indirect',
    sources: ['gruning2023'],
    auto: 'urge_today',
    envId: 'gate',
  },
  {
    id: 'if_then',
    level: 1,
    kind: 'setup',
    title: 'Viết một kế hoạch "nếu … thì …" cho lúc bạn hay lướt nhất',
    how: 'Chọn khoảnh khắc bạn hay lướt vô thức nhất và viết một câu: Nếu [tình huống], thì mình [việc làm thay]. Ví dụ: Nếu vừa ngồi vào bàn học, thì mình để điện thoại sang phòng khác. Dán câu đó ở nơi dễ thấy.',
    why: 'Phân tích gộp 94 thử nghiệm độc lập với hơn 8.000 người cho thấy kế hoạch dạng "nếu … thì …" giúp làm đúng điều đã định hơn hẳn chỉ đặt mục tiêu (hiệu ứng vừa đến lớn).',
    caveat: 'Đây là kết quả chung cho nhiều loại mục tiêu, chưa có thử nghiệm riêng cho việc giảm lướt.',
    evidence: 'strong',
    sources: ['gollwitzer2006'],
  },
  // ---------------------------------------------------------------- cấp 2
  {
    id: 'grayscale',
    level: 2,
    kind: 'setup',
    title: 'Chuyển màn hình sang đen trắng',
    how: 'Bật chế độ thang xám trong cài đặt trợ năng. Nên đặt lối tắt để bật tắt nhanh khi cần xem ảnh hay bản đồ.',
    why: 'Thử nghiệm thực địa đăng ký trước với 112 người cho thấy đổi sang đen trắng làm thời gian màn hình giảm ngay và nhiều hơn so với tự hẹn giới hạn. Các nghiên cứu ghi nhận mức giảm khoảng 22 đến 50 phút mỗi ngày.',
    caveat: 'Không thấy cải thiện tinh thần hay điểm số, số lần mở khóa chưa nhất quán giữa các nghiên cứu, và theo dõi chỉ vài tuần.',
    evidence: 'medium',
    sources: ['zimmermann2023'],
    envId: 'grayscale',
  },
  {
    id: 'home_screen',
    level: 2,
    kind: 'setup',
    title: 'Dời app lướt khỏi màn hình chính',
    how: 'Đưa Facebook, Instagram, TikTok vào một thư mục ở trang cuối, hoặc chỉ để trong thư viện ứng dụng. Muốn mở thì phải tìm, thêm vài bước.',
    why: 'Thêm vài bước trước khi mở app là một dạng ma sát, cùng nhóm với khoảng chờ mà thử nghiệm 280 người đã dùng.',
    caveat: 'Chưa có thử nghiệm riêng cho việc dời biểu tượng.',
    evidence: 'indirect',
    sources: ['gruning2023'],
    envId: 'home_screen',
  },
  {
    id: 'delay_gate',
    level: 2,
    kind: 'setup',
    title: 'Đặt cổng chờ trước khi mở app lướt',
    how: 'Dùng Phím tắt (iPhone) hoặc ứng dụng tự động hóa (Android) để mỗi lần mở Facebook, Instagram hay TikTok thì hiện trang Khoan đã trước. Có thể dùng một app làm chậm như one sec. Xem cách làm chi tiết ở nút bên dưới.',
    why: 'Thử nghiệm thực địa 280 người trong 6 tuần: khoảng chờ trước khi mở app làm số lần mở thật giảm 57%. Tính năng hiệu quả nhất là cho phép bỏ qua ngay.',
    caveat: 'Phần thực địa không có nhóm đối chứng ngẫu nhiên; phần tách từng tính năng là thí nghiệm trực tuyến 500 người. Nghiên cứu về app one sec, không phải trang Khoan đã.',
    evidence: 'medium',
    sources: ['gruning2023'],
    envId: 'gate',
  },
  {
    id: 'streak_off',
    level: 2,
    kind: 'setup',
    title: 'Bỏ các chuỗi điểm danh (streak)',
    how: 'Để chuỗi (Snapchat, Locket, điểm danh trong game) đứt, và nhắn bạn bè một câu: mình không giữ chuỗi nữa. Chuỗi là thứ bắt bạn mở app mỗi ngày dù không muốn.',
    why: 'Chuỗi điểm danh đòi hỏi tương tác mỗi 24 giờ. Khảo sát 2.483 thiếu niên ở Bỉ thấy dùng điện thoại quá mức có liên hệ với việc giữ chuỗi Snapchat, nhưng mối liên hệ yếu.',
    caveat: 'Chỉ có khảo sát cắt ngang, chưa có thử nghiệm cho thấy bỏ chuỗi giúp được. Làm vì chi phí thấp và vì nó gỡ một lý do bắt buộc phải mở app, không phải vì có bằng chứng mạnh.',
    evidence: 'unclear',
    sources: ['vanessen2023'],
  },
  // ---------------------------------------------------------------- cấp 3
  {
    id: 'shorts_off',
    level: 3,
    kind: 'setup',
    title: 'Gỡ hoặc ẩn video ngắn: TikTok, Reels, YouTube Shorts',
    how: 'Gỡ TikTok. Với Instagram và YouTube, tắt hoặc ẩn Reels và Shorts nếu app cho phép, hoặc chỉ xem trên máy tính. Giữ lại YouTube để xem video dài, Zalo và Messenger để nhắn tin.',
    why: 'Phân tích gộp 71 nghiên cứu (98.299 người) thấy dùng video ngắn nhiều đi cùng chú ý kém hơn (r = −0,38) và kiểm soát xung động kém hơn (r = −0,41). Các thí nghiệm ngắn cũng cho thấy cứ chuyển qua lại giữa các video làm người xem chán hơn.',
    caveat: 'Chưa có thử nghiệm gỡ video ngắn rồi đo chú ý. Hãy coi đây là thử nghiệm của chính bạn: làm 2 tuần rồi xem số phút và cảm giác tập trung của mình.',
    evidence: 'unclear',
    sources: ['nguyen2025', 'tam2024'],
    counter:
      'Phần lớn nghiên cứu trong phân tích gộp là khảo sát cắt ngang nên chưa chứng minh được video ngắn gây ra khó tập trung; người khó tập trung cũng có thể tìm đến video ngắn nhiều hơn. Tổng thời gian xem liên hệ yếu hơn nhiều so với kiểu dùng khó kiềm chế, nên điều đáng để ý là cách bạn lướt chứ không chỉ số phút.',
    counterSources: ['reason2025', 'ebster2026'],
  },
  {
    id: 'watch_whole',
    level: 3,
    kind: 'daily',
    title: 'Xem trọn một video rồi mới chuyển, không tua, không vuốt',
    how: 'Chọn một video, xem hết hoặc tắt hẳn. Khi tay muốn tua hay vuốt sang video khác, dừng lại và để video chạy tiếp. Tích khi hôm nay bạn làm được.',
    why: 'Bảy thí nghiệm (1.223 người) cho thấy người ta chuyển video để đỡ chán, nhưng chuyển qua lại lại làm chán hơn, kém hài lòng và thấy ít ý nghĩa hơn so với xem trọn một video.',
    caveat: 'Mỗi lần thử khoảng 10 phút, trong phòng thí nghiệm hoặc trực tuyến, nhiều người tham gia là sinh viên. Chưa đo tác động lâu dài lên khả năng tập trung.',
    evidence: 'medium',
    sources: ['tam2024'],
  },
  {
    id: 'limit_relative',
    level: 3,
    kind: 'setup',
    title: 'Giảm 10 đến 20% mỗi tuần thời gian của app lướt chính',
    how: 'Xem số phút tuần trước của app bạn lướt nhiều nhất (Thời gian sử dụng hoặc Digital Wellbeing). Hẹn giờ thấp hơn 10 đến 20% và giữ một tuần, rồi giảm tiếp. Đừng đặt mốc quá thấp ngay từ đầu.',
    why: 'Nghiên cứu năm 2026 gồm 4 thí nghiệm (873 người trẻ) cho thấy bảo người ta giữ mạng xã hội dưới 30 hoặc 60 phút mỗi ngày không cải thiện tinh thần, chủ yếu vì khoảng 95% không giữ nổi mốc đó. Các tác giả gợi ý giảm theo tỷ lệ 10 đến 20% có thể dễ giữ hơn.',
    caveat: 'Cách giảm theo tỷ lệ chưa được thử nghiệm. Nghiên cứu năm 2018 (143 sinh viên) từng thấy giới hạn 30 phút mỗi ngày giảm cô đơn và trầm cảm, nhưng bốn thí nghiệm năm 2026 không lặp lại được.',
    evidence: 'unclear',
    sources: ['bradley2026', 'hunt2018'],
    envId: 'time_limit',
  },
  // ---------------------------------------------------------------- cấp 4
  {
    id: 'replace_plan',
    level: 4,
    kind: 'setup',
    title: 'Ghi sẵn 3 việc sẽ làm thay khi tay muốn lướt',
    how: 'Viết 3 việc nhỏ làm được ngay (đi bộ quanh nhà, gọi một người bạn, đọc vài trang). Rồi viết: Nếu tay muốn mở app, thì mình làm một trong 3 việc này. Báo bạn bè và người thân là bạn nghỉ một tuần.',
    why: 'Có việc thay thế sẵn là một kế hoạch "nếu … thì …", dạng kế hoạch có bằng chứng mạnh nhất về việc giúp làm đúng điều đã định.',
    caveat: 'Chưa thử riêng cho việc nghỉ mạng xã hội.',
    evidence: 'strong',
    sources: ['gollwitzer2006'],
    needsAdult: true,
  },
  {
    id: 'sm_break_7',
    level: 4,
    kind: 'daily',
    title: 'Nghỉ hẳn Facebook, Instagram, TikTok trong 7 ngày',
    how: 'Chọn 7 ngày liền. Giữ Zalo, Messenger và YouTube xem video dài. Mỗi ngày tích khi bạn không mở các app đã chọn. Lỡ một ngày thì cứ làm tiếp, không bắt đầu lại.',
    why: 'Thử nghiệm ngẫu nhiên 154 người lớn: nghỉ Facebook, Instagram, Twitter, TikTok một tuần cải thiện sức khỏe tinh thần, giảm trầm cảm và lo âu so với nhóm dùng như thường. Thử nghiệm 2.743 người nghỉ Facebook 4 tuần cũng thấy cảm giác hạnh phúc tăng nhẹ.',
    caveat: 'Kết quả chung chưa đồng nhất: tổng quan 23 nghiên cứu chỉ thấy 9 nghiên cứu cải thiện, 7 nghiên cứu lẫn lộn; các phân tích gộp mới cho mức gần bằng không; nghỉ Facebook 4 tuần làm giảm hiểu biết tin tức. Cả hai thử nghiệm trên đều ở người lớn. Dưới 16 tuổi nên làm cùng người lớn.',
    evidence: 'unclear',
    sources: ['lambert2022', 'allcott2020', 'plackett2023', 'bradley2026'],
    needsAdult: true,
  },
];

export const LEVELS: readonly DetoxLevel[] = [1, 2, 3, 4];

export function tasksOfLevel(level: DetoxLevel): DetoxTask[] {
  return TASKS.filter((t) => t.level === level);
}

export function taskById(id: string): DetoxTask | undefined {
  return TASKS.find((t) => t.id === id);
}

// ---------------------------------------------------------------- mức hỗ trợ

export interface TierInfo {
  label: string;
  /** Cấp cao nhất được đề xuất. Cấp cao hơn chỉ khi người dùng tự chọn. */
  maxLevel: DetoxLevel;
  /** Số ngày tối thiểu ở một cấp trước khi xét sang cấp. */
  minDaysAtLevel: number;
  /** Số nhiệm vụ đầu tiên của mỗi cấp được tính là bắt buộc; phần còn lại là thêm. */
  requiredPerLevel: number;
  blurb: string;
}

export const TIERS: Record<DetoxTier, TierInfo> = {
  light: {
    label: 'Mức hỗ trợ nhẹ',
    maxLevel: 2,
    minDaysAtLevel: 5,
    requiredPerLevel: 99,
    blurb: 'Chỉ cần vài thay đổi nhỏ. Đi nhanh hơn: mỗi cấp tối thiểu 5 ngày, và dừng ở cấp 2.',
  },
  moderate: {
    label: 'Mức hỗ trợ vừa',
    maxLevel: 3,
    minDaysAtLevel: 7,
    requiredPerLevel: 99,
    blurb: 'Đi đều: mỗi cấp tối thiểu 7 ngày, tới cấp 3. Cấp 4 chỉ khi bạn tự chọn.',
  },
  heavy: {
    label: 'Mức hỗ trợ nhiều',
    maxLevel: 4,
    minDaysAtLevel: 7,
    requiredPerLevel: 2,
    blurb: 'Đi chậm và chắc: mỗi cấp chỉ bắt buộc 2 việc, tối thiểu 7 ngày. Nên có người lớn tin cậy hoặc chuyên gia đồng hành.',
  },
};

/** Mốc tạm để chọn điểm xuất phát. Không phải ngưỡng chẩn đoán. Đã ghi lý do ở docs/ENGINE.md. */
export const TIER_MINUTES = { moderateFrom: 180, heavyFrom: 300 } as const;

export const SELF_QUESTIONS: readonly string[] = [
  'Mình mở điện thoại để lướt dù đã tự hứa là không, hoặc mở rồi mới nhớ ra không có lý do.',
  'Việc lướt làm mình đi ngủ muộn hơn dự định.',
  'Mình đã thử giảm lướt nhưng không giữ được.',
  'Việc lướt làm việc học hoặc việc cần làm bị dồn lại.',
  'Khi xa điện thoại một lúc, mình thấy bồn chồn hoặc khó chịu rõ rệt.',
];

export const SELF_ANSWERS: readonly string[] = ['Không bao giờ', 'Thỉnh thoảng', 'Nhiều ngày', 'Gần như mỗi ngày'];

/** App luôn được giữ nguyên, không bao giờ xuất hiện trong nhiệm vụ gỡ hay chặn. */
export const PROTECTED_APPS: readonly string[] = ['zalo', 'messenger', 'youtube video dài', 'video dài', 'gmail', 'google classroom', 'zoom', 'teams'];
