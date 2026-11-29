-- Giới hạn dung lượng mỗi tài khoản và nhật ký lỗi kỹ thuật từ trình duyệt.
-- Chạy sau 20261202000000_countdowns.sql. Chạy lại không đổi gì.

-- 1. Nhật ký lỗi từ trình duyệt (không chứa nội dung người dùng nhập). Người dùng chỉ ghi và đọc phần của mình.
create table if not exists public.client_errors (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  message    text not null check (char_length(message) between 1 and 500),
  stack      text check (char_length(stack) <= 4000),
  path       text check (char_length(path) <= 200),
  ua         text check (char_length(ua) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists client_errors_user_idx    on public.client_errors (user_id);
create index if not exists client_errors_created_idx on public.client_errors (created_at desc);

alter table public.client_errors enable row level security;
drop policy if exists client_errors_owner on public.client_errors;
create policy client_errors_owner on public.client_errors
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.client_errors from anon, authenticated;
grant select, insert on public.client_errors to authenticated;

-- 2. Chỉ mục đầy đủ theo người dùng cho bảng thoughts (trước đó chỉ có chỉ mục một phần), để đếm dòng nhanh.
create index if not exists thoughts_user_idx on public.thoughts (user_id);

-- 3. Trần kích thước cho thiết lập cá nhân (jsonb): client đã chuẩn hóa, đây là lớp chặn ở DB.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_settings_prefs_size' and conrelid = 'public.user_settings'::regclass
  ) then
    alter table public.user_settings add constraint user_settings_prefs_size check (octet_length(prefs::text) <= 10000);
  end if;
end $$;

-- 4. Giới hạn số dòng mỗi người. Trigger mức câu lệnh: mỗi lần INSERT chỉ đếm một lần cho mỗi người,
--    kể cả khi chèn nhiều dòng cùng lúc. Chỉ đếm tối đa max+1 dòng nên chi phí có trần.
create or replace function public.enforce_row_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  max_rows integer;
  uid uuid;
  n integer;
begin
  max_rows := tg_argv[0]::integer;
  for uid in select distinct user_id from new_rows loop
    execute format(
      'select count(*) from (select 1 from %I.%I where user_id = $1 limit %s) s',
      tg_table_schema, tg_table_name, max_rows + 1
    ) into n using uid;
    if n > max_rows then
      raise exception 'Đã đạt giới hạn % dòng trong "%" cho mỗi tài khoản. Hãy xóa bớt dữ liệu cũ rồi thử lại.', max_rows, tg_table_name
        using errcode = 'check_violation';
    end if;
  end loop;
  return null;
end;
$$;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('areas', 60), ('projects', 300), ('tasks', 10000), ('time_entries', 50000),
      ('weekly_goals', 5000), ('fixed_blocks', 500), ('plan_blocks', 50000), ('day_states', 5000),
      ('thoughts', 5000), ('drift_logs', 50000), ('drift_days', 5000), ('urges', 50000),
      ('experiments', 1000), ('countdowns', 200), ('client_errors', 200)
    ) as v(tbl, lim)
  loop
    execute format('drop trigger if exists %I on public.%I', t.tbl || '_row_limit', t.tbl);
    execute format(
      'create trigger %I after insert on public.%I referencing new table as new_rows for each statement execute function public.enforce_row_limit(%s)',
      t.tbl || '_row_limit', t.tbl, t.lim
    );
  end loop;
end $$;

-- 5. Tự kiểm tra: sai chỗ nào thì hủy cả giao dịch.
do $$
declare
  n integer;
begin
  select count(*) into n from pg_trigger t where t.tgname ~ '_row_limit$' and not t.tgisinternal;
  if n <> 15 then
    raise exception 'giới hạn: cần 15 trigger, hiện có %', n;
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relname = 'client_errors' and c.relrowsecurity
  ) then
    raise exception 'client_errors chưa bật RLS';
  end if;
end $$;
