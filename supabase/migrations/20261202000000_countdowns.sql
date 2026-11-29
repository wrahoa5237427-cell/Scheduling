-- Đếm ngược tới các mốc lớn (kỳ thi, hạn nộp...). Chạy sau 20261201000000_schema.sql. Chạy lại không đổi gì.
create table if not exists public.countdowns (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  due_at     timestamptz not null,
  area_id    uuid references public.areas (id) on delete set null,
  note       text check (char_length(note) <= 500),
  done       boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists countdowns_user_due_idx on public.countdowns (user_id, due_at);
create index if not exists countdowns_area_idx     on public.countdowns (area_id);

alter table public.countdowns enable row level security;

drop policy if exists countdowns_owner on public.countdowns;
create policy countdowns_owner on public.countdowns
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.countdowns from anon, authenticated;
grant select, insert, update, delete on public.countdowns to authenticated;
