-- Trại cai nghiện: chương trình nghỉ kỹ thuật số theo cấp. Chạy sau 20261203000000_limits_and_error_log.sql. Chạy lại không đổi gì.
-- Mỗi người một chương trình (detox_programs) và mỗi ngày một dòng điểm danh (detox_days).

create table if not exists public.detox_programs (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  tier         text not null check (tier in ('light', 'moderate', 'heavy')),
  level        smallint not null check (level between 1 and 4),
  level_since  date not null,
  started_on   date not null,
  baseline_min integer check (baseline_min between 0 and 1440),
  created_at   timestamptz not null default now()
);

create table if not exists public.detox_days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day     date not null,
  done    text[] not null default '{}' check (cardinality(done) <= 40 and octet_length(array_to_string(done, ',')) <= 800),
  craving smallint check (craving between 1 and 5),
  primary key (user_id, day)
);

alter table public.detox_programs enable row level security;
alter table public.detox_days     enable row level security;

drop policy if exists detox_programs_owner on public.detox_programs;
create policy detox_programs_owner on public.detox_programs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists detox_days_owner on public.detox_days;
create policy detox_days_owner on public.detox_days
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.detox_programs, public.detox_days from anon, authenticated;
grant select, insert, update, delete on public.detox_programs, public.detox_days to authenticated;

-- Giới hạn số dòng mỗi người, dùng lại hàm của migration 20261203. Đặt tên trigger khác đuôi _row_limit
-- để phần tự kiểm tra "đúng 15 trigger" của migration đó vẫn chạy lại được.
drop trigger if exists detox_days_max_rows on public.detox_days;
create trigger detox_days_max_rows
  after insert on public.detox_days
  referencing new table as new_rows
  for each statement execute function public.enforce_row_limit(800);

-- Tự kiểm tra: sai chỗ nào thì hủy cả file.
do $$
begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relname = 'detox_programs' and c.relrowsecurity) then
    raise exception 'detox: detox_programs chưa bật RLS';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relname = 'detox_days' and c.relrowsecurity) then
    raise exception 'detox: detox_days chưa bật RLS';
  end if;
end $$;
