-- Lịch học: schema đầy đủ cho nhiều người dùng (cài mới).
--
-- CÁCH DÙNG: tạo một project Supabase MỚI, mở SQL Editor, dán cả file này và bấm Run. Chỉ cần chạy một lần.
-- Cả file là một giao dịch: sai ở đâu thì hủy hết. Chạy lại lần hai trên project đã cài thì không đổi gì.
--
-- Nguyên tắc:
--   * Mọi bảng dữ liệu người dùng đều có user_id (mặc định auth.uid()) và RLS: mỗi người chỉ đọc/ghi dữ liệu của mình.
--   * Không có dữ liệu dùng chung và không có danh sách lĩnh vực cố định. Mỗi người tự tạo lĩnh vực của mình (bảng areas).
--   * Xóa tài khoản (hàm delete_my_account) xóa sạch mọi dòng của người đó nhờ ON DELETE CASCADE.
--
-- Đang dùng một project cũ từ bản trước (có bảng areas dùng chung và các cột *_legacy)? File này KHÔNG chạy trên đó được.
-- Hoặc tạo project mới, hoặc chạy supabase/reset_dev.sql trước (XÓA SẠCH dữ liệu ứng dụng) rồi mới chạy file này.

-- ---------------------------------------------------------------- 0. Hàm dùng chung
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- completed_at do DB quản lý: client chỉ cần đổi status.
create or replace function public.set_task_completed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'DONE' then
    if tg_op = 'UPDATE' and old.status = 'DONE' then
      new.completed_at := coalesce(old.completed_at, now());
    else
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- 1. Lĩnh vực (mỗi người tự tạo)
-- Client chỉ lưu trữ lĩnh vực (archived), không xóa, nên bên dưới không cấp quyền delete.
create table if not exists public.areas (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 60),
  color          text not null default 'blue'
                   check (color in ('blue', 'sky', 'teal', 'green', 'amber', 'orange', 'rose', 'slate')),
  kind           text not null default 'target' check (kind in ('target', 'limit')),
  weight         smallint not null default 2 check (weight between 1 and 3),
  preferred_part text not null default 'any' check (preferred_part in ('any', 'morning', 'afternoon', 'evening')),
  sort_order     integer not null default 0,
  archived       boolean not null default false,
  created_at     timestamptz not null default now()
);

-- Khóa ngoại tới areas để DEFERRABLE INITIALLY DEFERRED: khi xóa tài khoản, auth.users cascade xuống areas và các bảng
-- con theo thứ tự không xác định. Dời kiểm tra tới cuối giao dịch thì thứ tự không còn quan trọng, mà vẫn chặn được
-- việc xóa một lĩnh vực còn dữ liệu.

-- ---------------------------------------------------------------- 2. Dự án, việc, phiên học, mục tiêu tuần
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  area_id     uuid not null references public.areas (id) deferrable initially deferred,
  description text check (char_length(description) <= 2000),
  status      text not null default 'ACTIVE' check (status in ('ACTIVE', 'COMPLETED', 'ARCHIVED')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.tasks (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title             text not null check (char_length(btrim(title)) between 1 and 200),
  description       text check (char_length(description) <= 5000),
  area_id           uuid not null references public.areas (id) deferrable initially deferred,
  project_id        uuid references public.projects (id) on delete set null,
  status            text not null default 'TODO' check (status in ('TODO', 'DONE')),
  priority          text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
  due_date          date,
  estimated_minutes integer check (estimated_minutes between 1 and 1440),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  completed_at      timestamptz
);

-- plan_block_id cố ý KHÔNG có khóa ngoại: "Xếp lại tuần" xóa rồi tạo lại các khối tự xếp (id mới) trong khi timer có thể
-- đang giữ id cũ. Khóa ngoại cứng sẽ làm phiên học không lưu được. Id mồ côi thì vô hại.
create table if not exists public.time_entries (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  area_id          uuid not null references public.areas (id) deferrable initially deferred,
  project_id       uuid references public.projects (id) on delete set null,
  task_id          uuid references public.tasks (id) on delete set null,
  started_at       timestamptz not null,
  ended_at         timestamptz not null,
  duration_seconds integer not null check (duration_seconds >= 0),
  outcome          text check (outcome in ('done', 'partial', 'wandering')),
  next_step        text check (char_length(next_step) <= 200),
  planned_seconds  integer check (planned_seconds >= 0),
  distractions     integer not null default 0 check (distractions >= 0),
  tab_leaves       integer not null default 0 check (tab_leaves >= 0),
  plan_block_id    uuid,
  away_seconds     integer not null default 0 check (away_seconds >= 0),
  phone_state      text check (phone_state in ('other_room', 'bag', 'desk', 'near')),
  phone_dnd        boolean not null default false,
  created_at       timestamptz not null default now(),
  check (ended_at >= started_at)
);

-- target_minutes = mục tiêu (kind target) hoặc giới hạn (kind limit). 0 = không đặt.
create table if not exists public.weekly_goals (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  area_id        uuid not null references public.areas (id) deferrable initially deferred,
  target_minutes integer not null check (target_minutes between 0 and 10080),
  week_start     date not null check (extract(isodow from week_start) = 1), -- thứ Hai
  created_at     timestamptz not null default now(),
  unique (user_id, area_id, week_start)
);

-- ---------------------------------------------------------------- 3. Lịch tuần
-- fixed_blocks: việc cố định (lớp học, giờ làm, ăn, đi lại...). Hoặc lặp theo thứ (weekday 1 = thứ Hai ... 7 = Chủ nhật),
-- hoặc một ngày cụ thể. Việc qua nửa đêm đã được client tách thành hai dòng, nên luôn có end_min > start_min.
create table if not exists public.fixed_blocks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 1 and 80),
  kind       text not null default 'other'
               check (kind in ('school', 'class', 'work', 'sleep', 'meal', 'chore', 'commute', 'other')),
  weekday    smallint check (weekday between 1 and 7),
  on_date    date,
  start_min  integer not null check (start_min between 0 and 1439),
  end_min    integer not null check (end_min between 1 and 1440),
  created_at timestamptz not null default now(),
  check ((weekday is null) <> (on_date is null)),
  check (end_min > start_min)
);

create table if not exists public.plan_blocks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  start_min  integer not null check (start_min between 0 and 1439),
  end_min    integer not null check (end_min between 1 and 1440),
  area_id    uuid not null references public.areas (id) deferrable initially deferred,
  task_id    uuid references public.tasks (id) on delete set null,
  title      text check (char_length(title) <= 120),
  status     text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  source     text not null default 'auto' check (source in ('auto', 'manual')),
  locked     boolean not null default false,
  created_at timestamptz not null default now(),
  check (end_min > start_min)
);

-- day_states: trạng thái từng ngày (năng lượng, ngày nghỉ, đã khép ngày chưa, bước đầu tiên cho mai).
create table if not exists public.day_states (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day       date not null,
  energy    text check (energy in ('tired', 'ok', 'alert')),
  rest      boolean not null default false,
  closed_at timestamptz,
  next_step text check (char_length(next_step) <= 200),
  primary key (user_id, day)
);

create table if not exists public.thoughts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 500),
  resolved   boolean not null default false,
  created_at timestamptz not null default now()
);

-- user_settings: thiết lập cá nhân, mỗi người một dòng. Client chuẩn hóa nội dung bằng safePrefs trước khi lưu.
create table if not exists public.user_settings (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  prefs      jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object'),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- 4. Lướt vô thức
-- Mỗi lần lướt do người dùng tự ghi (hoặc ghi từ Khoan đã, từ lúc quay lại tab khi đang học).
create table if not exists public.drift_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  at_min     smallint not null check (at_min between 0 and 1439),
  minutes    integer not null check (minutes between 1 and 720),
  source     text not null default 'feed' check (source in ('feed', 'video', 'game', 'chat', 'other')),
  trigger    text check (trigger in ('bored', 'tired', 'avoid', 'habit', 'notice', 'other')),
  worth      text check (worth in ('worth', 'neutral', 'not_worth')),
  planned    boolean not null default false,
  via        text not null default 'manual' check (via in ('manual', 'pause', 'focus')),
  created_at timestamptz not null default now()
);

-- Số liệu cả ngày lấy từ Screen Time / Digital Wellbeing, nhập tay, mỗi ngày một dòng.
create table if not exists public.drift_days (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day     date not null,
  minutes integer not null check (minutes between 0 and 1440),
  pickups integer check (pickups between 0 and 5000),
  primary key (user_id, day)
);

-- Mỗi lần bấm trang Khoan đã.
create table if not exists public.urges (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  at_min     smallint not null check (at_min between 0 and 1439),
  src        text not null default 'khác' check (char_length(src) between 1 and 40),
  outcome    text not null check (outcome in ('stopped', 'alt', 'timed', 'needed', 'opened')),
  wait_sec   smallint not null default 0 check (wait_sec between 0 and 120),
  created_at timestamptz not null default now()
);

-- Thử nghiệm bản thân. Mỗi người chỉ có một thử nghiệm đang chạy tại một thời điểm (tránh trộn hai thay đổi).
create table if not exists public.experiments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind          text not null check (char_length(kind) between 1 and 40),
  metric        text not null check (metric in ('unplanned_min', 'device_min', 'wander_per_hour', 'done_rate')),
  start_day     date not null,
  days          smallint not null default 7 check (days between 3 and 28),
  baseline_days smallint not null default 7 check (baseline_days between 3 and 28),
  status        text not null default 'running' check (status in ('running', 'done', 'stopped')),
  note          text check (char_length(note) <= 200),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------- 5. Chỉ mục
create index if not exists areas_user_idx             on public.areas (user_id, sort_order);
create index if not exists projects_user_status_idx   on public.projects (user_id, status);
create index if not exists projects_area_idx          on public.projects (area_id);
create index if not exists tasks_user_status_due_idx  on public.tasks (user_id, status, due_date);
create index if not exists tasks_project_idx          on public.tasks (project_id);
create index if not exists tasks_area_idx             on public.tasks (area_id);
create index if not exists time_entries_user_start_idx on public.time_entries (user_id, started_at desc);
create index if not exists time_entries_task_idx      on public.time_entries (task_id);
create index if not exists time_entries_project_idx   on public.time_entries (project_id);
create index if not exists time_entries_area_idx      on public.time_entries (area_id);
create index if not exists weekly_goals_area_idx      on public.weekly_goals (area_id);
create index if not exists fixed_blocks_user_idx      on public.fixed_blocks (user_id);
create index if not exists plan_blocks_user_day_idx   on public.plan_blocks (user_id, day);
create index if not exists plan_blocks_area_idx       on public.plan_blocks (area_id);
create index if not exists plan_blocks_task_idx       on public.plan_blocks (task_id) where task_id is not null;
create index if not exists thoughts_open_idx          on public.thoughts (user_id, created_at desc) where not resolved;
create index if not exists drift_logs_user_day_idx    on public.drift_logs (user_id, day desc);
create index if not exists urges_user_day_idx         on public.urges (user_id, day desc);
create index if not exists experiments_user_idx       on public.experiments (user_id, created_at desc);
create unique index if not exists experiments_one_running_idx on public.experiments (user_id) where status = 'running';

-- ---------------------------------------------------------------- 6. Trigger
drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();

drop trigger if exists tasks_set_completed_at on public.tasks;
create trigger tasks_set_completed_at before insert or update on public.tasks
  for each row execute function public.set_task_completed_at();

drop trigger if exists user_settings_set_updated_at on public.user_settings;
create trigger user_settings_set_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- 7. RLS: chỉ chủ sở hữu đọc/ghi
alter table public.areas        enable row level security;
alter table public.projects     enable row level security;
alter table public.tasks        enable row level security;
alter table public.time_entries enable row level security;
alter table public.weekly_goals enable row level security;
alter table public.fixed_blocks enable row level security;
alter table public.plan_blocks  enable row level security;
alter table public.day_states   enable row level security;
alter table public.thoughts     enable row level security;
alter table public.user_settings enable row level security;
alter table public.drift_logs   enable row level security;
alter table public.drift_days   enable row level security;
alter table public.urges        enable row level security;
alter table public.experiments  enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array[
    'areas', 'projects', 'tasks', 'time_entries', 'weekly_goals', 'fixed_blocks', 'plan_blocks', 'day_states',
    'thoughts', 'user_settings', 'drift_logs', 'drift_days', 'urges', 'experiments'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_owner', t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------- 8. Quyền (tường minh, không phụ thuộc default của Supabase)
revoke all on
  public.areas, public.projects, public.tasks, public.time_entries, public.weekly_goals, public.fixed_blocks,
  public.plan_blocks, public.day_states, public.thoughts, public.user_settings, public.drift_logs, public.drift_days,
  public.urges, public.experiments
  from anon, authenticated;

grant select, insert, update on public.areas to authenticated;
grant select, insert, update, delete on
  public.projects, public.tasks, public.time_entries, public.weekly_goals, public.fixed_blocks, public.plan_blocks,
  public.day_states, public.thoughts, public.user_settings, public.drift_logs, public.drift_days, public.urges,
  public.experiments
  to authenticated;

-- ---------------------------------------------------------------- 9. Xóa tài khoản và toàn bộ dữ liệu của chính mình
-- Người dùng bấm nút trong Cài đặt, client gọi supabase.rpc('delete_my_account'). Chỉ xóa được tài khoản của chính mình
-- (auth.uid()). Mọi bảng ở trên đều tham chiếu auth.users với ON DELETE CASCADE nên dữ liệu bị xóa theo.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Chưa đăng nhập';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------- 10. Tự kiểm tra: sai chỗ nào thì hủy cả file
do $$
declare
  bad text;
begin
  select string_agg(c.relname, ', ') into bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    and c.relname in (
      'areas', 'projects', 'tasks', 'time_entries', 'weekly_goals', 'fixed_blocks', 'plan_blocks', 'day_states',
      'thoughts', 'user_settings', 'drift_logs', 'drift_days', 'urges', 'experiments'
    );
  if bad is not null then
    raise exception 'schema: RLS chưa bật ở: %', bad;
  end if;

  select string_agg(table_name, ', ') into bad
  from information_schema.columns
  where table_schema = 'public' and column_name = 'area_id' and data_type <> 'uuid'
    and table_name in ('projects', 'tasks', 'time_entries', 'weekly_goals', 'plan_blocks');
  if bad is not null then
    raise exception 'schema: area_id không phải uuid ở: %. Đây có vẻ là project cũ, hãy dùng project mới hoặc chạy reset_dev.sql trước.', bad;
  end if;

  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'delete_my_account') then
    raise exception 'schema: thiếu hàm delete_my_account';
  end if;
end $$;
