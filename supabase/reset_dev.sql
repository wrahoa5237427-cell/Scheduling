-- Lịch học: XÓA SẠCH toàn bộ dữ liệu ứng dụng trong schema public. KHÔNG THỂ HOÀN TÁC.
--
-- Chỉ dùng khi bạn muốn tái sử dụng một project Supabase cũ (từ bản trước, còn bảng areas dùng chung và cột *_legacy)
-- thay vì tạo project mới. Sau khi chạy file này, chạy tiếp migrations/20261201000000_schema.sql.
-- Tài khoản đăng nhập (auth.users) không bị xóa.
--
-- Nếu project của bạn còn chứa bảng khác không thuộc ứng dụng này thì KHÔNG chạy file này: nó chỉ xóa đúng các bảng
-- có tên dưới đây, nhưng hãy đọc kỹ danh sách trước khi chạy.
begin;

drop table if exists
  public.experiments, public.urges, public.drift_days, public.drift_logs,
  public.plan_blocks, public.day_states, public.thoughts, public.user_settings, public.fixed_blocks,
  public.time_entries, public.tasks, public.projects, public.weekly_goals,
  public.areas, public.areas_legacy
  cascade;

drop function if exists public.delete_my_account();
drop function if exists public.set_task_completed_at();
drop function if exists public.set_updated_at();

commit;
