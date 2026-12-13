// Các type bám sát tên cột trong Postgres (snake_case) để không cần lớp mapping.
export type AreaId = string;
export type AreaKind = 'target' | 'limit';
export type AreaColor = 'blue' | 'sky' | 'teal' | 'green' | 'amber' | 'orange' | 'rose' | 'slate';
export type DayPart = 'any' | 'morning' | 'afternoon' | 'evening';

/** Lĩnh vực do người dùng tự tạo (Toán, IELTS, Lập trình...). */
export interface Area {
  id: AreaId;
  name: string;
  color: AreaColor;
  kind: AreaKind; // target = mục tiêu tối thiểu; limit = giới hạn tối đa, không xếp lịch
  weight: number; // 1 thấp, 2 vừa, 3 cao: ai được giữ chỗ trước khi thiếu thời gian
  preferred_part: DayPart;
  sort_order: number;
  archived: boolean;
}
export type AreaInput = Pick<Area, 'name' | 'color' | 'kind' | 'weight' | 'preferred_part'>;

export type TaskStatus = 'TODO' | 'DONE';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
export type ProjectStatus = 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  area_id: AreaId;
  project_id: string | null;
  status: TaskStatus;
  priority: Priority;
  due_date: string | null; // YYYY-MM-DD
  estimated_minutes: number | null;
  created_at: string;
  completed_at: string | null;
}
export type TaskInput = Pick<
  Task,
  'title' | 'description' | 'area_id' | 'project_id' | 'priority' | 'due_date' | 'estimated_minutes'
>;

export interface Project {
  id: string;
  name: string;
  area_id: AreaId;
  description: string | null;
  status: ProjectStatus;
  created_at: string;
}
export type ProjectInput = Pick<Project, 'name' | 'area_id' | 'description'>;

/** Kết quả một phiên học, do người học tự chọn (self-monitoring). */
export type Outcome = 'done' | 'partial' | 'wandering';

export interface TimeEntry {
  id: string;
  area_id: AreaId;
  project_id: string | null;
  task_id: string | null;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  outcome: Outcome | null;
  next_step: string | null; // "Mai bắt đầu từ đâu?"
  planned_seconds: number | null;
  distractions: number; // số lần bấm "Mình vừa lạc"
  tab_leaves: number; // số lần rời tab đủ lâu
  plan_block_id: string | null;
  away_seconds: number; // tổng số giây rời tab (chỉ tính các lần đủ lâu)
  phone_state: PhoneState | null; // điện thoại đặt ở đâu lúc học (tự khai)
  phone_dnd: boolean; // đã bật Không làm phiền lúc học (tự khai)
}
/** Ba cột mới là tùy chọn để mã cũ và dữ liệu cũ vẫn hợp lệ. */
export type TimeEntryInput = Omit<TimeEntry, 'id' | 'away_seconds' | 'phone_state' | 'phone_dnd'> &
  Partial<Pick<TimeEntry, 'away_seconds' | 'phone_state' | 'phone_dnd'>>;

/** Điện thoại đặt ở đâu khi học. Không phải đúng/sai: web chỉ so sánh các phiên của chính người dùng. */
export type PhoneState = 'other_room' | 'bag' | 'desk' | 'near';

export interface WeeklyGoal {
  id: string;
  area_id: AreaId;
  target_minutes: number;
  week_start: string; // YYYY-MM-DD (thứ Hai)
}

/** Việc cố định lặp theo thứ trong tuần (weekday 1 = thứ Hai ... 7 = Chủ nhật) hoặc một ngày cụ thể. */
export type FixedKind = 'school' | 'class' | 'work' | 'sleep' | 'meal' | 'chore' | 'commute' | 'other';
export interface FixedBlock {
  id: string;
  title: string;
  kind: FixedKind;
  weekday: number | null;
  on_date: string | null;
  start_min: number; // phút kể từ 00:00
  end_min: number;
}
export type FixedBlockInput = Omit<FixedBlock, 'id'>;

export type PlanStatus = 'planned' | 'done' | 'skipped';
export type PlanSource = 'auto' | 'manual';
export interface PlanBlock {
  id: string;
  day: string; // YYYY-MM-DD
  start_min: number;
  end_min: number;
  area_id: AreaId;
  task_id: string | null;
  title: string | null;
  status: PlanStatus;
  source: PlanSource;
  locked: boolean;
}
export type PlanBlockInput = Omit<PlanBlock, 'id'>;

export type Energy = 'tired' | 'ok' | 'alert';
export interface DayState {
  day: string;
  energy: Energy | null;
  rest: boolean;
  closed_at: string | null;
  next_step: string | null;
}

export interface Thought {
  id: string;
  body: string;
  resolved: boolean;
  created_at: string;
}

/** Mốc đếm ngược tới một mục tiêu lớn (kỳ thi, hạn nộp...). due_at là ISO có múi giờ, hiển thị theo giờ local. */
export interface Countdown {
  id: string;
  title: string;
  due_at: string;
  area_id: AreaId | null;
  note: string | null;
  done: boolean;
  created_at: string;
}
export type CountdownInput = Pick<Countdown, 'title' | 'due_at' | 'area_id' | 'note'>;

/** Thiết lập cá nhân, lưu dạng JSON trong user_settings.prefs. */
export interface Prefs {
  wake_min: number; // giờ bắt đầu ngày (phút từ 00:00)
  sleep_min: number; // giờ muộn nhất còn học
  buffer_pct: number; // % thời gian để trống làm dự phòng
  focus_min: number; // độ dài khối học mong muốn
  min_block: number;
  max_block: number;
  day_cap_min: number; // trần phút học mỗi ngày
  study_days_target: number; // số ngày học mục tiêu mỗi tuần
  transition_min: number; // chuẩn bị và đi lại trước giờ học/lớp
  best_part: DayPart; // lúc tỉnh táo nhất
  start_cue: string; // "Khi ... thì ..." (implementation intention)
  track_tab_leaves: boolean;
  setup_skipped: boolean;
  leisure_cap_min: number; // quỹ lướt mỗi ngày (phút), 0 = tắt
  bed_min: number; // giờ đi ngủ mong muốn (phút từ 00:00)
  wind_down_min: number; // thời gian hạ nhịp trước giờ ngủ, 0 = tắt
  gate_wait_sec: number; // số giây chờ ở trang Khoan đã
  urge_plan: string; // "Khi ... thì ..." dùng lúc muốn lướt (implementation intention)
  alternatives: string[]; // việc thay thế do người dùng tự viết, tối đa 5
  env_done: string[]; // mã các thay đổi môi trường đã làm
  streak_on: boolean; // hiện chuỗi không lướt (mặc định bật, tắt được)
  streak_since: string | null; // ISO: lúc bắt đầu chuỗi hiện tại, null = chưa bắt đầu
  streak_best_sec: number; // kỷ lục (giây), giữ nguyên khi đặt lại
  streak_total_sec: number; // tổng các chuỗi đã kết thúc (giây), giữ nguyên khi đặt lại
  morning_min: number; // dậy, vệ sinh, ăn sáng: số phút sau giờ bắt đầu ngày, không xếp học
  after_min: number; // nghỉ sau buổi học hoặc làm cuối ngày (về nhà, ăn nhẹ), không xếp học
  lunch_start_min: number; // giờ ăn trưa mong muốn (phút từ 00:00)
  lunch_len_min: number; // 0 = không chừa giờ ăn trưa
  dinner_start_min: number; // giờ ăn tối mong muốn
  dinner_len_min: number; // 0 = không chừa giờ ăn tối
  auto_plan: boolean; // tự xếp lịch mỗi ngày khi mở web
}

// ---------------------------------------------------------------- Lướt vô thức
export type DriftSource = 'feed' | 'video' | 'game' | 'chat' | 'other';
export type DriftTrigger = 'bored' | 'tired' | 'avoid' | 'habit' | 'notice' | 'other';
export type DriftWorth = 'worth' | 'neutral' | 'not_worth';
export type DriftVia = 'manual' | 'pause' | 'focus';

/** Một lần lướt do người dùng tự ghi (hoặc ghi từ trang Khoan đã, từ lúc quay lại tab khi đang học). */
export interface DriftLog {
  id: string;
  day: string; // YYYY-MM-DD theo giờ địa phương lúc bắt đầu
  at_min: number; // phút trong ngày lúc bắt đầu, 0..1439
  minutes: number; // 1..720
  source: DriftSource;
  trigger: DriftTrigger | null;
  worth: DriftWorth | null; // nhìn lại thấy có đáng không
  planned: boolean; // đã hẹn trước (hẹn giờ ở Khoan đã)
  via: DriftVia;
}
export type DriftLogInput = Omit<DriftLog, 'id'>;

/** Số liệu cả ngày lấy từ Screen Time / Digital Wellbeing do người dùng nhập tay. */
export interface DriftDay {
  day: string;
  minutes: number;
  pickups: number | null;
}

/** Kết quả một lần bấm Khoan đã. stopped/alt = không lướt; timed = lướt có hẹn; needed = dùng thật sự; opened = vẫn mở. */
export type UrgeOutcome = 'stopped' | 'alt' | 'timed' | 'needed' | 'opened';
export interface Urge {
  id: string;
  day: string;
  at_min: number;
  src: string; // nhãn ứng dụng (TikTok, Facebook...), tối đa 40 ký tự
  outcome: UrgeOutcome;
  wait_sec: number;
}
export type UrgeInput = Omit<Urge, 'id'>;

/** Thử nghiệm bản thân: đổi một thứ trong vài ngày rồi so với tuần trước đó. */
export type ExperimentMetric = 'unplanned_min' | 'device_min' | 'wander_per_hour' | 'done_rate';
export type ExperimentStatus = 'running' | 'done' | 'stopped';
export interface Experiment {
  id: string;
  kind: string; // mã trong features/environment/catalog.ts
  metric: ExperimentMetric;
  start_day: string; // ngày bắt đầu áp dụng thay đổi
  days: number; // số ngày thử
  baseline_days: number; // số ngày đối chiếu trước start_day
  status: ExperimentStatus;
  note: string | null;
  created_at: string;
}
export type ExperimentInput = Pick<Experiment, 'kind' | 'metric' | 'start_day' | 'days' | 'baseline_days'> & {
  note?: string | null;
};

/** Trại cai nghiện: chương trình nghỉ kỹ thuật số theo cấp (bảng detox_programs và detox_days). */
export type DetoxTier = 'light' | 'moderate' | 'heavy';
export type DetoxLevel = 1 | 2 | 3 | 4;
export interface DetoxProgram {
  tier: DetoxTier;
  level: DetoxLevel;
  level_since: string; // ngày bắt đầu ở cấp hiện tại
  started_on: string; // ngày bắt đầu chương trình
  baseline_min: number | null; // trung vị số phút điện thoại mỗi ngày lúc bắt đầu; null nếu chưa đủ số liệu
}
export interface DetoxDay {
  day: string;
  done: string[]; // mã nhiệm vụ đã tích trong ngày
  craving: number | null; // 1 đến 5
}
