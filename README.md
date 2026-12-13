# Lịch học

Web cá nhân để quản lý việc học và thời gian: hôm nay phải làm gì, việc nào quá hạn, thời gian đang đi đâu, và coding có đang ăn hết thời gian của IELTS / Toán HSG / việc trên lớp không.

Đây là công cụ cho một người dùng, không phải SaaS. Ưu tiên: chạy ổn định, đơn giản, nhanh.

## Stack

| Lớp | Công nghệ |
| --- | --- |
| Frontend | Vite, React 18, TypeScript, React Router |
| Backend | Supabase: Auth (email + mật khẩu), Postgres, Row Level Security |
| Hosting | Vercel (static, SPA rewrite) |

Không có server riêng: trình duyệt nói chuyện thẳng với Supabase, RLS đảm bảo mỗi tài khoản chỉ thấy dữ liệu của mình. Chưa có tính năng file/ảnh nên chưa dùng Supabase Storage.

## Cấu trúc thư mục

```text
supabase/migrations/   schema SQL (bảng, ràng buộc, index, trigger, RLS, grants)
src/
  lib/                 logic thuần, có test: ngày, định dạng, thống kê, timer
  data/                api.ts (mọi truy cập DB) + DataProvider (state trung tâm)
  components/          Layout, Dialog, Toast, icons, thanh thời gian
  features/            auth, dashboard, tasks, projects, focus, goals
  styles/              tokens -> base -> layout -> components
```

## Chạy local

```bash
npm install
cp .env.example .env      # điền URL + publishable key của Supabase
npm run dev
npm test                  # test logic trong src/lib
npm run typecheck
```

Cần Node 20 trở lên để chạy app. `npm test` chạy TypeScript trực tiếp nên cần Node 22.18 trở lên.

## Thiết lập Supabase

1. Tạo một project Supabase **mới**, mở SQL Editor, chạy lần lượt từng file trong `supabase/migrations/` theo thứ tự tên: `20261201000000_schema.sql`, `20261202000000_countdowns.sql`, `20261203000000_limits_and_error_log.sql` rồi `20261204000000_detox.sql` (hai bảng của Trại cai nghiện; chưa chạy file này thì trang Trại cai nghiện chỉ hiện hướng dẫn, phần còn lại của web vẫn chạy) (dán từng file vào SQL Editor và bấm Run, hoặc `supabase db push`). Mỗi file chạy một lần; file schema tự kiểm tra ở cuối và hủy cả giao dịch nếu có gì sai.
   Đang dùng một project cũ từ bản trước (có bảng `areas` dùng chung và cột `*_legacy`)? File trên sẽ báo lỗi và không đổi gì. Hoặc tạo project mới, hoặc chạy `supabase/reset_dev.sql` trước (**xóa sạch dữ liệu ứng dụng**, không hoàn tác được) rồi mới chạy schema.
2. Lấy **Project URL** và **publishable key** ở Project Settings > API.
3. Authentication > Providers > Email: nếu không muốn xác nhận email thì tắt "Confirm email".
4. Ứng dụng dành cho nhiều người dùng: ai đăng ký cũng có dữ liệu riêng (RLS chặn đọc dữ liệu của người khác). Authentication > URL Configuration: đặt Site URL và Redirect URLs đúng địa chỉ web. Email xác nhận mặc định của Supabase bị giới hạn số thư mỗi giờ; khi có nhiều người dùng, cấu hình SMTP riêng (Authentication > SMTP) và dịch mẫu email sang tiếng Việt.
5. Người dùng tự xóa tài khoản và toàn bộ dữ liệu ở Cài đặt (gọi hàm `delete_my_account` trong schema).

## Biến môi trường

| Tên | Ý nghĩa |
| --- | --- |
| `VITE_SUPABASE_URL` | URL project Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable (anon) key. An toàn để lộ ở trình duyệt vì đã có RLS. Không bao giờ dùng service_role key ở đây. |
| `VITE_CONTACT_EMAIL` | (Không bắt buộc) Email liên hệ hiện ở cuối trang Quyền riêng tư và Điều khoản. |

## Deploy lên Vercel

1. Import repo vào Vercel (framework tự nhận Vite: build `npm run build`, output `dist`).
2. Thêm hai biến môi trường ở trên cho Production (và Preview nếu cần).
3. Deploy. `vercel.json` đã có rewrite về `index.html` để reload ở `/tasks`, `/focus`... không bị 404.

## Quy tắc nghiệp vụ cần biết

- Tuần bắt đầu từ thứ Hai, theo giờ máy của bạn.
- "Hôm nay" gồm việc có hạn hôm nay (chưa xong và đã xong) và việc hoàn thành trong hôm nay. "Quá hạn" là việc chưa xong có hạn trước hôm nay. "Sắp tới" là 7 ngày tới.
- `completed_at` do database tự đặt khi đổi status; client chỉ đổi `TODO`/`DONE`.
- Mục tiêu tuần tự chuyển sang các tuần sau cho đến khi bạn đổi. Đặt 0 hoặc để trống nghĩa là không có mục tiêu.
- Coding dùng mục tiêu như một giới hạn: vượt thì chỉ nhắc, không khóa timer.
- Timer tính theo mốc thời gian (không đếm tick) nên tab nền hay reload không làm sai giờ. Phiên đang chạy được lưu trong `localStorage`.

## Known issues

- Timer đang chạy chỉ nằm trên thiết bị bắt đầu nó (localStorage). Mở app ở máy khác sẽ không thấy phiên đang chạy; các phiên đã kết thúc thì đồng bộ bình thường.
- Một phiên qua nửa đêm được tính hết vào ngày bắt đầu.
- Đổi lĩnh vực của project sau khi tạo chưa hỗ trợ (tránh lệch với các việc bên trong).

## Future improvements (chưa làm, ngoài scope V1)

- Weekly review (màn hình tổng kết tuần, xem các tuần trước)
- Tìm kiếm việc, phím tắt
- Thêm thời gian thủ công khi quên bật timer
- Timer đồng bộ giữa các thiết bị (bảng `active_timer`)
- Option "đánh dấu xong" ngay khi kết thúc phiên focus gắn với một việc
- Lặp lại việc theo lịch (recurring)

## Theo dõi lỗi và giới hạn dung lượng

- Khi giao diện gặp lỗi, trình duyệt của người đã đăng nhập gửi một báo lỗi kỹ thuật (thông báo lỗi, vết gọi hàm, đường dẫn, loại trình duyệt; không kèm nội dung người dùng nhập) vào bảng `client_errors`. Xem lỗi gần đây trong SQL Editor:
  `select created_at, path, message from public.client_errors order by created_at desc limit 50;`
- Dọn báo lỗi cũ: `delete from public.client_errors where created_at < now() - interval '30 days';`
- Mỗi tài khoản có trần số dòng cho từng bảng (ví dụ 60 lĩnh vực, 10.000 việc, 50.000 phiên học, 200 mốc đếm ngược), do trigger `enforce_row_limit` áp ở DB. Muốn đổi trần, tạo lại trigger của bảng đó với con số mới (xem `20261203000000_limits_and_error_log.sql`).
