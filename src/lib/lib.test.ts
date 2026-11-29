import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Task, TimeEntry, WeeklyGoal } from '../types.ts';
import { addDays, daysBetween, formatDueLabel, formatWeekRange, parseISODate, startOfWeek, toISODate, weekStartISO } from './dates.ts';
import { formatClock, formatDuration, hoursToMinutes, minutesToHours } from './format.ts';
import {
  elapsedSeconds, markDistraction, markTabLeave, parseStoredTimer, pauseTimer, remainingSeconds, resumeTimer, startTimer,
} from './timer.ts';
import type { ActiveTimer } from './timer.ts';
import { bucketTasks, compareOpen, effectiveTargets, minutesByDay, sumByArea, totalOf } from './stats.ts';
import { DEFAULT_PREFS, normalizePrefs } from './prefs.ts';
import { colorVars } from './areas.ts';

test('dates: tuần bắt đầu từ thứ Hai, kể cả khi hôm nay là Chủ nhật', () => {
  assert.equal(weekStartISO(new Date(2026, 10, 22)), '2026-11-16'); // Chủ nhật
  assert.equal(weekStartISO(new Date(2026, 10, 16)), '2026-11-16'); // thứ Hai
  assert.equal(toISODate(startOfWeek(new Date(2026, 10, 18))), '2026-11-16');
  assert.equal(formatWeekRange('2026-11-16'), '16/11 – 22/11');
});

test('dates: cộng ngày, khoảng cách ngày, nhãn hạn', () => {
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(daysBetween('2026-11-16', '2026-11-20'), 4);
  assert.equal(parseISODate('2026-11-16').getDate(), 16);
  assert.equal(formatDueLabel('2026-11-16', '2026-11-16'), 'Hôm nay');
  assert.equal(formatDueLabel('2026-11-17', '2026-11-16'), 'Ngày mai');
  assert.equal(formatDueLabel('2026-11-15', '2026-11-16'), 'Hôm qua');
});

test('format: thời lượng và đồng hồ', () => {
  assert.equal(formatDuration(4800), '1h 20m');
  assert.equal(formatDuration(2700), '45m');
  assert.equal(formatDuration(30), '<1m');
  assert.equal(formatDuration(0), '0m');
  assert.equal(formatClock(75), '01:15');
  assert.equal(formatClock(3725), '1:02:05');
  assert.equal(hoursToMinutes(1.5), 90);
  assert.equal(minutesToHours(90), 1.5);
});

const input = { area_id: 'a1', project_id: null, task_id: null, plan_block_id: null, title: null, cue: null, plannedSeconds: 1500 };

test('timer: tạm dừng và tiếp tục cộng dồn đúng', () => {
  let t = startTimer(input, 1_000_000);
  assert.equal(elapsedSeconds(t, 1_030_000), 30);
  t = pauseTimer(t, 1_060_000);
  assert.equal(elapsedSeconds(t, 5_000_000), 60); // đang dừng thì không chạy
  t = resumeTimer(t, 2_000_000);
  assert.equal(elapsedSeconds(t, 2_010_000), 70);
  assert.equal(remainingSeconds(t, 2_010_000), 1500 - 70);
  assert.ok(remainingSeconds(t, 2_000_000 + 2_000_000) < 0, 'quá giờ dự định thì âm');
});

test('timer: đếm lần lạc và rời tab', () => {
  let t = startTimer(input, 0);
  t = markDistraction(markDistraction(t));
  t = markTabLeave(t);
  assert.equal(t.distractions, 2);
  assert.equal(t.tabLeaves, 1);
});

test('timer: đọc dữ liệu lưu trữ hỏng thì trả null, hợp lệ thì giữ nguyên', () => {
  const good = startTimer(input, 1234);
  assert.deepEqual(parseStoredTimer(JSON.stringify(good)), good);
  assert.equal(parseStoredTimer(null), null);
  assert.equal(parseStoredTimer('{oops'), null);
  const bad = { ...good, plannedSeconds: -5 } as ActiveTimer;
  assert.equal(parseStoredTimer(JSON.stringify(bad)), null);
  assert.equal(parseStoredTimer(JSON.stringify({ ...good, distractions: 1.5 })), null);
});

function entry(area: string, startedAt: string, seconds: number): TimeEntry {
  return {
    id: startedAt + area, area_id: area, project_id: null, task_id: null, started_at: startedAt, ended_at: startedAt,
    duration_seconds: seconds, outcome: null, next_step: null, planned_seconds: null, distractions: 0, tab_leaves: 0, plan_block_id: null,
  };
}

test('stats: tổng theo lĩnh vực động và theo ngày', () => {
  const day = new Date(2026, 10, 16, 8, 0).toISOString();
  const entries = [entry('math', day, 3600), entry('math', day, 1800), entry('ielts', day, 600)];
  const sums = sumByArea(entries, new Date(2026, 10, 16), new Date(2026, 10, 17));
  assert.deepEqual(sums, { math: 5400, ielts: 600 });
  assert.equal(totalOf(sums), 6000);
  assert.deepEqual(minutesByDay(entries), { '2026-11-16': 100 });
});

test('stats: mục tiêu chuyển tiếp sang tuần sau cho tới khi đổi', () => {
  const goals: WeeklyGoal[] = [
    { id: '1', area_id: 'math', target_minutes: 600, week_start: '2026-11-02' },
    { id: '2', area_id: 'math', target_minutes: 900, week_start: '2026-11-16' },
    { id: '3', area_id: 'ielts', target_minutes: 120, week_start: '2026-11-23' },
  ];
  assert.deepEqual(effectiveTargets(goals, '2026-11-09'), { math: 600 });
  assert.deepEqual(effectiveTargets(goals, '2026-11-16'), { math: 900 });
  assert.deepEqual(effectiveTargets(goals, '2026-11-30'), { math: 900, ielts: 120 });
});

function task(id: string, over: Partial<Task>): Task {
  return {
    id, title: id, description: null, area_id: 'math', project_id: null, status: 'TODO', priority: 'MEDIUM',
    due_date: null, estimated_minutes: null, created_at: '2026-11-01T00:00:00Z', completed_at: null, ...over,
  };
}

test('stats: sắp xếp việc theo hạn rồi ưu tiên; chia nhóm hôm nay/quá hạn/sắp tới', () => {
  const tasks = [
    task('later', { due_date: '2026-11-20' }),
    task('none', {}),
    task('today-low', { due_date: '2026-11-16', priority: 'LOW' }),
    task('today-high', { due_date: '2026-11-16', priority: 'HIGH' }),
    task('over', { due_date: '2026-11-10' }),
    task('far', { due_date: '2026-12-30' }),
    task('done', { status: 'DONE', completed_at: '2026-11-16T03:00:00.000Z', due_date: '2026-11-01' }),
  ];
  const sorted = tasks.filter((t) => t.status === 'TODO').sort(compareOpen).map((t) => t.id);
  assert.deepEqual(sorted, ['over', 'today-high', 'today-low', 'later', 'far', 'none']);
  const b = bucketTasks(tasks, '2026-11-16');
  assert.deepEqual(b.overdue.map((t) => t.id), ['over']);
  assert.deepEqual(b.today.map((t) => t.id).slice(0, 2), ['today-high', 'today-low']);
  assert.deepEqual(b.upcoming.map((t) => t.id), ['later']);
});

test('prefs: dữ liệu hỏng không bao giờ ném lỗi và luôn nằm trong khoảng hợp lệ', () => {
  assert.deepEqual(normalizePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(normalizePrefs('xyz'), DEFAULT_PREFS);
  const p = normalizePrefs({ wake_min: 'x', buffer_pct: 999, focus_min: 5, min_block: 30, max_block: 25, best_part: 'night', start_cue: 'a'.repeat(500) });
  assert.equal(p.wake_min, DEFAULT_PREFS.wake_min);
  assert.equal(p.buffer_pct, 50);
  assert.ok(p.max_block >= p.min_block);
  assert.ok(p.focus_min >= p.min_block && p.focus_min <= p.max_block);
  assert.equal(p.best_part, 'any');
  assert.equal(p.start_cue.length, 160);
  const swapped = normalizePrefs({ wake_min: 600, sleep_min: 700 });
  assert.ok(swapped.sleep_min - swapped.wake_min >= 240);
});

test('areas: biến màu theo lĩnh vực', () => {
  assert.equal(colorVars('teal')['--c-solid'], 'var(--a-teal-solid)');
});
