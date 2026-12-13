import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const UPDATED = '11/12/2026';
/** Email liên hệ hiện ở cuối hai trang. Đặt biến môi trường VITE_CONTACT_EMAIL để hiện. */
const CONTACT = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim();

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Contact() {
  return (
    <Section title="Liên hệ">
      <p>
        {CONTACT ? (
          <>
            Mọi câu hỏi hoặc yêu cầu về dữ liệu, gửi tới <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
          </>
        ) : (
          'Mọi câu hỏi hoặc yêu cầu về dữ liệu, hãy liên hệ người đã gửi cho bạn đường dẫn của web này.'
        )}
      </p>
    </Section>
  );
}

function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="legal-page">
      <p>
        <Link to="/" className="link-btn">
          ← Về Lịch học
        </Link>
      </p>
      <h1>{title}</h1>
      <p className="muted">Cập nhật lần cuối: {UPDATED}</p>
      {children}
      <Contact />
    </main>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Chính sách quyền riêng tư">
      <p>
        Lịch học là một ứng dụng web giúp bạn xếp thời gian tự học vào khoảng trống thật trong tuần. Trang này nói rõ web lưu những gì, để làm
        gì, và bạn kiểm soát dữ liệu của mình ra sao.
      </p>
      <Section title="Web lưu những gì">
        <ul>
          <li>
            <strong>Tài khoản:</strong> địa chỉ email và mật khẩu. Mật khẩu được dịch vụ đăng nhập mã hóa một chiều, chủ web không đọc được.
          </li>
          <li>
            <strong>Nội dung bạn nhập:</strong> lĩnh vực, việc, dự án, mốc đếm ngược, mục tiêu tuần, lịch cố định, kế hoạch tuần, ý nghĩ ghi nhanh
            và thiết lập cá nhân.
          </li>
          <li>
            <strong>Khi học:</strong> các phiên học (giờ bắt đầu, giờ kết thúc, kết quả), số lần rời tab và số lần bị gián đoạn nếu bạn bật theo
            dõi, và tình trạng điện thoại do bạn tự chọn.
          </li>
          <li>
            <strong>Thói quen dùng điện thoại:</strong> các lần lướt bạn tự ghi, số liệu cả ngày bạn tự nhập, các lần bấm "Khoan đã" và thử nghiệm
            bản thân. Web không đọc được thời gian dùng ứng dụng trên máy bạn.
          </li>
          <li>
            <strong>Báo lỗi kỹ thuật:</strong> khi web gặp lỗi, nó gửi thông báo lỗi, vết gọi hàm, đường dẫn trang và loại trình duyệt để chủ web
            sửa lỗi. Báo lỗi không kèm nội dung bạn nhập.
          </li>
        </ul>
      </Section>
      <Section title="Web không làm gì">
        <p>
          Web không thu vị trí, danh bạ, ảnh, micro hay camera, và không đọc nội dung ứng dụng khác trên máy bạn. Web không có quảng cáo và không
          dùng công cụ theo dõi quảng cáo.
        </p>
      </Section>
      <Section title="Dữ liệu được dùng để làm gì">
        <p>
          Chỉ để vận hành chức năng cho chính bạn: hiển thị, tính kế hoạch, thống kê tiến độ và sửa lỗi. Chủ web không bán dữ liệu của bạn và không
          chia sẻ cho bên thứ ba, ngoài các nhà cung cấp hạ tầng nêu dưới đây.
        </p>
      </Section>
      <Section title="Dữ liệu nằm ở đâu">
        <ul>
          <li>
            <strong>Supabase:</strong> cơ sở dữ liệu và dịch vụ đăng nhập, máy chủ đặt tại Seoul (Hàn Quốc). Email xác nhận và email đặt lại mật
            khẩu cũng được gửi qua hệ thống này.
          </li>
          <li>
            <strong>Vercel:</strong> phát trang web tới trình duyệt của bạn.
          </li>
          <li>
            <strong>Google Fonts:</strong> phông chữ Roboto được tải từ Google, nên khi mở web, trình duyệt của bạn gửi một yêu cầu tới Google (kèm
            địa chỉ IP).
          </li>
        </ul>
        <p>Các nhà cung cấp này có thể ghi nhật ký truy cập kỹ thuật, ví dụ địa chỉ IP, theo chính sách của họ.</p>
      </Section>
      <Section title="Trên trình duyệt của bạn">
        <p>
          Để web hoạt động, trình duyệt lưu phiên đăng nhập, tùy chọn giao diện sáng hoặc tối và một vài trạng thái tạm như phiên học đang chạy.
          Đăng xuất hoặc xóa dữ liệu trang trong trình duyệt sẽ xóa chúng.
        </p>
        <p>
          Để mở nhanh, web còn lưu tạm trong trình duyệt một bản sao dữ liệu học của bạn (việc, lịch, phiên học, ghi chú, số liệu dùng điện thoại,
          mốc đếm ngược và thiết lập). Bản sao này chỉ nằm trên thiết bị của bạn, được thay bằng dữ liệu mới nhất mỗi lần web tải lại và bị xóa
          khi bạn đăng xuất. Nếu dùng máy chung, hãy đăng xuất sau khi dùng.
        </p>
      </Section>
      <Section title="Bảo mật">
        <p>
          Kết nối dùng HTTPS. Cơ sở dữ liệu có quy tắc để mỗi tài khoản chỉ đọc và ghi được dữ liệu của chính mình, và mỗi tài khoản có giới hạn
          dung lượng hợp lý. Không hệ thống nào an toàn tuyệt đối, vì vậy hãy dùng mật khẩu riêng và đủ mạnh.
        </p>
      </Section>
      <Section title="Thời gian lưu và xóa dữ liệu">
        <p>
          Dữ liệu được giữ cho tới khi bạn xóa. Trong Cài đặt có nút "Xóa tài khoản và dữ liệu": khi bạn xác nhận, tài khoản cùng toàn bộ dữ liệu,
          kể cả báo lỗi kỹ thuật, bị xóa. Bản sao lưu của nhà cung cấp hạ tầng (nếu có) hết hạn theo chính sách của họ.
        </p>
      </Section>
      <Section title="Quyền của bạn">
        <p>
          Bạn xem dữ liệu ngay trong ứng dụng, sửa hoặc xóa từng mục, xuất các phiên học ra tệp CSV ở Cài đặt, và xóa toàn bộ tài khoản bất cứ lúc
          nào. Bạn cũng có thể gửi email để hỏi hoặc yêu cầu bản sao dữ liệu.
        </p>
      </Section>
      <Section title="Bạn dưới 16 tuổi">
        <p>
          Nếu bạn dưới 16 tuổi, hãy dùng web cùng sự đồng ý của cha mẹ hoặc người giám hộ. Cha mẹ hoặc người giám hộ có thể liên hệ để xóa dữ liệu
          của con.
        </p>
      </Section>
      <Section title="Thay đổi chính sách">
        <p>Khi chính sách thay đổi, ngày cập nhật ở đầu trang sẽ đổi. Hãy xem lại trang này thỉnh thoảng.</p>
      </Section>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Điều khoản sử dụng">
      <Section title="Đồng ý với điều khoản">
        <p>
          Khi tạo tài khoản hoặc dùng Lịch học, bạn đồng ý với điều khoản này và với <Link to="/privacy">Chính sách quyền riêng tư</Link>.
        </p>
      </Section>
      <Section title="Về dịch vụ">
        <p>
          Lịch học là một dự án cá nhân đang phát triển và được cung cấp "nguyên trạng". Tính năng có thể thay đổi, web có thể gián đoạn hoặc có
          lỗi. Chủ web cố gắng sửa nhanh nhưng không cam kết web hoạt động liên tục.
        </p>
      </Section>
      <Section title="Tài khoản của bạn">
        <p>
          Bạn tự giữ kín mật khẩu và chịu trách nhiệm về những gì diễn ra trong tài khoản. Hãy dùng email của chính bạn, mỗi người một tài khoản
          riêng.
        </p>
      </Section>
      <Section title="Dữ liệu của bạn">
        <p>
          Nội dung bạn nhập thuộc về bạn. Bạn cho phép web lưu và xử lý nội dung đó để cung cấp chức năng, như mô tả trong Chính sách quyền riêng
          tư.
        </p>
      </Section>
      <Section title="Cách dùng hợp lý">
        <p>Bạn không được:</p>
        <ul>
          <li>cố truy cập dữ liệu của người khác;</li>
          <li>tấn công, dò quét hoặc làm quá tải hệ thống;</li>
          <li>tạo hàng loạt tài khoản hoặc dữ liệu rác;</li>
          <li>dùng web vào mục đích trái pháp luật.</li>
        </ul>
        <p>Mỗi tài khoản có giới hạn dung lượng hợp lý để web chạy ổn định cho mọi người.</p>
      </Section>
      <Section title="Tạm khóa và xóa tài khoản">
        <p>
          Chủ web có thể tạm khóa hoặc xóa tài khoản vi phạm điều khoản hoặc gây hại cho hệ thống, và sẽ cố gắng báo trước khi có thể.
        </p>
      </Section>
      <Section title="Không phải lời khuyên chuyên môn">
        <p>
          Gợi ý về lịch học, nghỉ ngơi và thói quen dùng điện thoại chỉ mang tính tham khảo, không phải lời khuyên y tế, tâm lý hay giáo dục chuyên
          môn. Nếu bạn gặp khó khăn nghiêm trọng về giấc ngủ, lo âu hay việc dùng thiết bị, hãy trao đổi với người lớn tin cậy hoặc chuyên gia.
        </p>
      </Section>
      <Section title="Giới hạn trách nhiệm">
        <p>
          Trong phạm vi pháp luật cho phép, chủ web không chịu trách nhiệm về thiệt hại gián tiếp do dùng hoặc không dùng được web, kể cả mất dữ
          liệu. Những mốc thật sự quan trọng, bạn nên ghi lại thêm ở nơi khác.
        </p>
      </Section>
      <Section title="Thay đổi điều khoản">
        <p>Khi điều khoản thay đổi, ngày cập nhật ở đầu trang sẽ đổi. Tiếp tục dùng web nghĩa là bạn chấp nhận bản mới.</p>
      </Section>
      <Section title="Luật áp dụng">
        <p>Điều khoản này tuân theo pháp luật Việt Nam.</p>
      </Section>
    </LegalLayout>
  );
}
