import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import type { DayState, FixedBlock, PlanBlock, Task, TimeEntry } from '../types.ts';
import { DEFAULT_PREFS } from '../lib/prefs.ts';
import { addDays, toISODate } from '../lib/dates.ts';
import { fmtMin, parseHHMM, spanText, partOf, isoWeekday } from './time.ts';
import { breakFor, freeWindows, packWindow } from './windows.ts';
import { planWeek, splitMinutes } from './planner.ts';
import type { PlanArea, PlanInput, PlanResult } from './planner.ts';
import { assess } from './feasibility.ts';
import { buildToday, fitToMinutes, gapDays, lastNextStep, sortByEnergy } from './today.ts';
import { forecastCompletion } from './forecast.ts';
import { weeklyRhythm } from './rhythm.ts';
import { median, observations, outcomeCounts, partStats, yieldFactor } from './insights.ts';
import { BANNED_WORDS, deadlineCopy, feasibilityCopy, forecastCopy, returnCopy } from './copy.ts';

const prefs = { ...DEFAULT_PREFS };
const WEEK = '2026-11-16'; // thứ Hai

// Học chiều: 12:30 - 17:15, thứ Hai đến thứ Sáu (đúng kịch bản "12 giờ đã phải đi học")
const school: FixedBlock[] = [1, 2, 3, 4, 5].map((wd) => ({
  id: `s${wd}`,
  title: 'Học ở trường',
  kind: 'school',
  weekday: wd,
  on_date: null,
  start_min: 750,
  end_min: 1035,
}));
const areas: PlanArea[] = [
  { id: 'school', kind: 'target', weight: 2, preferred_part: 'any' },
  { id: 'ielts', kind: 'target', weight: 2, preferred_part: 'any' },
  { id: 'math', kind: 'target', weight: 3, preferred_part: 'any' },
  { id: 'review', kind: 'target', weight: 1, preferred_part: 'any' },
  { id: 'coding', kind: 'limit', weight: 1, preferred_part: 'any' },
];
function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    weekStart: WEEK,
    fromDay: WEEK,
    areas,
    targets: { school: 420, ielts: 420, math: 1680, review: 60, coding: 420 },
    done: {},
    keep: [],
    fixed: school,
    restDays: new Set<string>(),
    prefs,
    ...over,
  };
}
function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}
function checkNoConflicts(plan: PlanResult, fixed: FixedBlock[]): void {
  const byDay = new Map<string, { start: number; end: number }[]>();
  for (const b of plan.blocks) {
    const list = byDay.get(b.day) ?? [];
    for (const o of list) assert.ok(!overlaps(o, { start: b.start_min, end: b.end_min }), `chồng chéo ngày ${b.day}`);
    list.push({ start: b.start_min, end: b.end_min });
    byDay.set(b.day, list);
    assert.ok(b.start_min >= prefs.wake_min && b.end_min <= prefs.sleep_min, 'ngoài giờ cho phép');
    assert.ok(b.end_min - b.start_min >= prefs.min_block, 'khối quá ngắn');
    const wd = isoWeekday(b.day);
    for (const f of fixed.filter((x) => x.weekday === wd)) {
      assert.ok(
        !overlaps({ start: b.start_min, end: b.end_min }, { start: f.start_min - prefs.transition_min, end: f.end_min }),
        `đè lên việc cố định ngày ${b.day}`,
      );
    }
  }
  for (const [day, list] of byDay) {
    const total = list.reduce((s, w) => s + (w.end - w.start), 0);
    assert.ok(total <= prefs.day_cap_min, `vượt trần ngày ${day}`);
  }
}

test('time helpers', () => {
  assert.equal(fmtMin(450), '07:30');
  assert.equal(parseHHMM('07:30'), 450);
  assert.equal(parseHHMM('24:00'), 1440);
  assert.equal(parseHHMM('25:00'), null);
  assert.equal(parseHHMM('abc'), null);
  assert.equal(spanText(150), '2 giờ 30 phút');
  assert.equal(spanText(45), '45 phút');
  assert.equal(spanText(60), '1 giờ');
  assert.equal(partOf(450), 'morning');
  assert.equal(partOf(800), 'afternoon');
  assert.equal(partOf(1200), 'evening');
  assert.equal(isoWeekday('2026-11-16'), 1);
  assert.equal(isoWeekday('2026-11-22'), 7);
});

test('freeWindows: ngày học chiều còn khung buổi sáng và buổi tối', () => {
  const w = freeWindows(school, WEEK, prefs);
  // 12:30 trừ 30 phút chuẩn bị = 12:00; học đến 17:15
  assert.deepEqual(w, [
    { start: 390, end: 720 },
    { start: 1035, end: 1320 },
  ]);
  // Thứ Bảy không có lớp: một khoảng trống liền
  assert.deepEqual(freeWindows(school, '2026-11-21', prefs), [{ start: 390, end: 1320 }]);
});

test('freeWindows: fromMin cắt phần đã qua, bỏ khoảng quá ngắn', () => {
  assert.deepEqual(freeWindows(school, WEEK, prefs, 700), [
    { start: 700, end: 720 }, // đúng 20 phút = min_block nên còn giữ
    { start: 1035, end: 1320 },
  ]);
  assert.deepEqual(freeWindows(school, WEEK, prefs, 705), [{ start: 1035, end: 1320 }]); // chỉ 15 phút nên bỏ
});

test('packWindow: khối hợp lệ, có giờ nghỉ, không tràn khoảng trống', () => {
  for (const len of [20, 35, 55, 70, 95, 120, 285, 330, 930]) {
    const win = { start: 390, end: 390 + len };
    const slots = packWindow(win, prefs);
    let prevEnd = -1;
    let prevLen = 0;
    for (const s of slots) {
      const l = s.end - s.start;
      assert.ok(l >= prefs.min_block && l <= prefs.max_block, `độ dài ${l} (cửa sổ ${len})`);
      assert.ok(s.start >= win.start && s.end <= win.end, 'tràn cửa sổ');
      if (prevEnd >= 0) assert.ok(s.start - prevEnd >= breakFor(prevLen), 'thiếu giờ nghỉ');
      prevEnd = s.end;
      prevLen = l;
    }
    if (len >= prefs.min_block) assert.ok(slots.length >= 1);
  }
});

test('splitMinutes: tổng đúng và mỗi khối trong giới hạn', () => {
  const lens = splitMinutes(420, 11, 20, 50);
  assert.equal(lens.reduce((s, v) => s + v, 0), 420);
  assert.ok(lens.every((l) => l >= 20 && l <= 50));
  assert.deepEqual(splitMinutes(10, 1, 20, 50), [20]);
});

test('planWeek: mục tiêu khớp với lịch học chiều, không xung đột', () => {
  // Khoảng 34 giờ mỗi tuần: đủ chỗ khi đã trừ giờ ăn, nghỉ và dự phòng. (43 giờ thì không, và engine phải nói thật.)
  const targets = { school: 360, ielts: 360, math: 1260, review: 60, coding: 420 };
  const plan = planWeek(input({ targets }));
  checkNoConflicts(plan, school);
  const f = assess(plan, true);
  assert.notEqual(f.status, 'over', `với mục tiêu vừa sức phải đủ chỗ, nhưng ${JSON.stringify(f)}`);
  assert.equal(plan.planned.coding, undefined, 'lĩnh vực giới hạn không được xếp lịch');
  for (const id of ['school', 'ielts', 'math', 'review'] as const) {
    assert.ok((plan.planned[id] ?? 0) >= targets[id] - 10, `${id} thiếu`);
  }
  // Có khối ở buổi sáng ngày đi học (khung 06:30-12:00) và cả cuối tuần
  const mon = plan.blocks.filter((b) => b.day === WEEK);
  assert.ok(mon.some((b) => b.start_min < 720), 'ngày học chiều phải dùng buổi sáng');
  assert.ok(plan.blocks.some((b) => b.day === '2026-11-21'));
  assert.ok(plan.blocks.some((b) => b.day === '2026-11-22'));
});

test('planWeek: chừa dự phòng, tổng đã xếp không vượt sức chứa', () => {
  const plan = planWeek(input());
  const planned = plan.blocks.reduce((s, b) => s + (b.end_min - b.start_min), 0);
  assert.ok(planned <= plan.capacityMin);
  assert.ok(plan.slackMin >= 0);
  // sức chứa đã trừ 25% dự phòng nên nhỏ hơn tổng khoảng trống
  const raw = plan.days.reduce((s, d) => s + d.slotMin, 0);
  assert.ok(plan.capacityMin <= raw * 0.76 + 5);
});

test('planWeek: quá tải thì báo thiếu thật và giữ lĩnh vực ưu tiên cao trước', () => {
  const plan = planWeek(input({ targets: { school: 600, ielts: 600, math: 3600, review: 300 } }));
  checkNoConflicts(plan, school);
  const f = assess(plan, true);
  assert.equal(f.status, 'over');
  assert.ok(f.gapMin > 0);
  assert.ok(plan.shortfall.review > 0, 'ưu tiên thấp bị cắt trước');
  assert.ok((plan.planned.math ?? 0) > (plan.planned.review ?? 0));
  const sumPlanned = Object.values(plan.planned).reduce((s, v) => s + v, 0);
  assert.ok(sumPlanned <= plan.capacityMin);
});

test('planWeek: rải đều các khối qua nhiều ngày', () => {
  const plan = planWeek(input({ targets: { ielts: 120 } }));
  const days = new Set(plan.blocks.filter((b) => b.area_id === 'ielts').map((b) => b.day));
  assert.equal(days.size, 3);
});

test('planWeek: ngày nghỉ không có khối nào', () => {
  const rest = addDays(WEEK, 2);
  const plan = planWeek(input({ restDays: new Set([rest]) }));
  assert.ok(plan.blocks.every((b) => b.day !== rest));
});

test('planWeek: bắt đầu giữa tuần, không xếp vào quá khứ', () => {
  const from = addDays(WEEK, 3); // thứ Năm
  const plan = planWeek(input({ fromDay: from, nowMin: 600 }));
  assert.ok(plan.blocks.every((b) => b.day >= from));
  assert.ok(plan.blocks.filter((b) => b.day === from).every((b) => b.start_min >= 600));
  checkNoConflicts(plan, school);
});

test('planWeek: khối đã khóa được giữ và tính vào mục tiêu', () => {
  const keep: PlanBlock[] = [
    { id: 'k1', day: WEEK, start_min: 480, end_min: 540, area_id: 'math', task_id: null, title: null, status: 'planned', source: 'manual', locked: true },
  ];
  const plan = planWeek(input({ targets: { math: 60 }, keep }));
  assert.equal(plan.blocks.length, 0, 'mục tiêu đã được khối khóa che hết');
  const plan2 = planWeek(input({ targets: { ielts: 300 }, keep }));
  const mon = plan2.blocks.filter((b) => b.day === WEEK);
  assert.ok(mon.every((b) => !overlaps({ start: b.start_min, end: b.end_min }, { start: 480, end: 540 })));
});

test('planWeek: kết quả ổn định (cùng đầu vào, cùng đầu ra)', () => {
  assert.deepEqual(planWeek(input()), planWeek(input()));
});

test('planWeek: đã học rồi thì không xếp thêm; yieldFactor kéo dài nhu cầu', () => {
  const done = planWeek(input({ targets: { ielts: 120 }, done: { ielts: 120 } }));
  assert.equal(done.blocks.length, 0);
  const base = planWeek(input({ targets: { ielts: 240 } }));
  const lowYield = planWeek(input({ targets: { ielts: 240 }, yieldFactor: 0.6 }));
  assert.ok(lowYield.needMin > base.needMin);
});

test('assess: các trạng thái', () => {
  const empty = planWeek(input({ targets: {} }));
  assert.equal(assess(empty, false).status, 'empty');
  assert.equal(assess(planWeek(input({ targets: { ielts: 60 }, done: { ielts: 60 } })), true).status, 'done');
  assert.equal(assess(planWeek(input({ targets: { ielts: 120 } })), true).status, 'ok');
});

// ---------------------------------------------------------------- Hôm nay
const NOW = new Date(2026, 10, 16, 9, 0); // thứ Hai 09:00
const TODAY = '2026-11-16';
function task(id: string, over: Partial<Task> = {}): Task {
  return {
    id, title: `Việc ${id}`, description: null, area_id: 'math', project_id: null, status: 'TODO',
    priority: 'MEDIUM', due_date: TODAY, estimated_minutes: 30, created_at: `2026-11-1${id.length}T00:00:00Z`, completed_at: null, ...over,
  };
}
function block(id: string, start: number, end: number, over: Partial<PlanBlock> = {}): PlanBlock {
  return { id, day: TODAY, start_min: start, end_min: end, area_id: 'math', task_id: null, title: null, status: 'planned', source: 'auto', locked: false, ...over };
}
function entry(day: string, over: Partial<TimeEntry> = {}): TimeEntry {
  return {
    id: `e${day}${Math.random()}`, area_id: 'math', project_id: null, task_id: null,
    started_at: new Date(`${day}T08:00:00`).toISOString(), ended_at: new Date(`${day}T08:40:00`).toISOString(),
    duration_seconds: 2400, outcome: 'done', next_step: null, planned_seconds: 2400, distractions: 0, tab_leaves: 0, plan_block_id: null, ...over,
  };
}
function today(over: Partial<Parameters<typeof buildToday>[0]> = {}) {
  return buildToday({ now: NOW, today: TODAY, tasks: [], plan: [], fixed: school, dayStates: [], entries: [], restDays: new Set(), prefs, ...over });
}

test('buildToday: khối đang diễn ra là việc chính; sắp tới thì báo còn bao lâu', () => {
  const now = today({ plan: [block('a', 520, 580), block('b', 600, 650)] });
  assert.equal(now.primary?.id, 'a');
  assert.equal(now.primaryState, 'now');
  const soon = today({ plan: [block('b', 560, 600)] });
  assert.equal(soon.primaryState, 'soon');
  assert.equal(soon.minutesToPrimary, 20);
  const later = today({ plan: [block('c', 700, 740)] });
  assert.equal(later.primaryState, 'later');
});

test('buildToday: không có khối thì việc đầu tiên là việc chính; tối đa 3 việc, phần còn lại là một con số', () => {
  const tasks = ['1', '2', '3', '4', '5', '6'].map((id) => task(id));
  const v = today({ tasks });
  assert.equal(v.primary?.kind, 'task');
  assert.equal(v.primaryState, 'task');
  assert.equal(v.list.length, 3);
  assert.equal(v.moreCount, 2);
  const withBlock = today({ tasks, plan: [block('a', 520, 580)] });
  assert.equal(withBlock.list.length, 3);
  assert.equal(withBlock.moreCount, 3);
});

test('buildToday: việc chưa có hạn chỉ làm đầy cho đủ 3, không gây áp lực', () => {
  const undated = ['1', '2', '3', '4', '5'].map((id) => task(id, { due_date: null }));
  const v = today({ tasks: undated });
  assert.equal(v.list.length + (v.primary ? 1 : 0), 3);
  assert.equal(v.moreCount, 0);
});

test('buildToday: mốc chuẩn bị đi học tính bằng phút còn lại', () => {
  const v = today();
  assert.equal(v.deadline?.startMin, 750);
  assert.equal(v.deadline?.atMin, 720);
  assert.equal(v.deadline?.minutesLeft, 180); // 09:00 -> 12:00
  assert.match(deadlineCopy(v.deadline!), /3 giờ/);
  const late = buildToday({ now: new Date(2026, 10, 16, 12, 10), today: TODAY, tasks: [], plan: [], fixed: school, dayStates: [], entries: [], restDays: new Set(), prefs });
  assert.equal(late.deadline?.minutesLeft, 0);
  const sat = buildToday({ now: new Date(2026, 10, 21, 9, 0), today: '2026-11-21', tasks: [], plan: [], fixed: school, dayStates: [], entries: [], restDays: new Set(), prefs });
  assert.equal(sat.deadline, null);
});

test('buildToday: ngày nghỉ và ngày đã khép lại', () => {
  const rest: DayState = { day: TODAY, energy: null, rest: true, closed_at: null, next_step: null };
  assert.equal(today({ dayStates: [rest] }).phase, 'rest');
  const closed: DayState = { day: TODAY, energy: null, rest: false, closed_at: NOW.toISOString(), next_step: null };
  assert.equal(today({ dayStates: [closed] }).phase, 'closed');
});

test('sortByEnergy: mệt thì việc ngắn trước, tỉnh thì việc ưu tiên cao trước', () => {
  const a = task('1', { estimated_minutes: 90, priority: 'HIGH' });
  const b = task('2', { estimated_minutes: 10, priority: 'LOW' });
  assert.equal(sortByEnergy([a, b], 'tired')[0].id, '2');
  assert.equal(sortByEnergy([a, b], 'alert')[0].id, '1');
});

test('fitToMinutes: vừa khít, không nhồi quá; không vừa thì gợi ý bước nhỏ nhất', () => {
  const items = [{ minutes: 20 }, { minutes: 25 }, { minutes: 10 }, { minutes: 5 }];
  const r = fitToMinutes(items, 30);
  assert.equal(r.fits.reduce((s, i) => s + (i.minutes ?? 0), 0) <= 30, true);
  assert.ok(r.fits.length <= 3);
  const none = fitToMinutes([{ minutes: 60 }, { minutes: 45 }], 15);
  assert.equal(none.fits.length, 0);
  assert.equal(none.smallest?.minutes, 45);
});

test('returnNotice: chỉ hiện từ ngày thứ 3 vắng, bỏ qua ngày nghỉ, không có chữ gây áy náy', () => {
  const old = [entry('2026-11-10')]; // vắng 11,12,13,14,15 = 5 ngày
  const v = today({ entries: old, tasks: [task('1'), task('2', { due_date: '2026-11-12' })] });
  assert.equal(v.returnNotice?.days, 5);
  assert.equal(v.returnNotice?.overdueTasks, 1);
  const recent = today({ entries: [entry('2026-11-14')] });
  assert.equal(recent.returnNotice, null); // vắng 15 => 1 ngày
  const rested = today({ entries: old, restDays: new Set(['2026-11-12', '2026-11-13', '2026-11-14']) });
  assert.equal(rested.returnNotice, null); // chỉ còn 2 ngày vắng thật
  assert.equal(today({ entries: [] }).returnNotice, null);
  const c = returnCopy(v.returnNotice!);
  for (const w of BANNED_WORDS) assert.ok(!(c.title + c.body).toLowerCase().includes(w), `từ cấm: ${w}`);
  assert.equal(gapDays([entry('2026-11-16')], TODAY, new Set()), 0);
});

test('lastNextStep: lấy ghi chú mới nhất, hết hiệu lực khi đã có phiên mới hơn không ghi chú', () => {
  const e1 = entry('2026-11-15', { next_step: 'Làm tiếp bài 3 trang 12' });
  assert.equal(lastNextStep([e1], [], TODAY), 'Làm tiếp bài 3 trang 12');
  const e2 = entry('2026-11-16', { next_step: null });
  assert.equal(lastNextStep([e1, e2], [], TODAY), null);
  const note: DayState = { day: '2026-11-15', energy: null, rest: false, closed_at: null, next_step: 'Mở đề số 4' };
  assert.equal(lastNextStep([], [note], TODAY), 'Mở đề số 4');
  const old = entry('2026-11-01', { next_step: 'cũ' });
  assert.equal(lastNextStep([old], [], TODAY), null);
});

// ---------------------------------------------------------------- Dự báo, nhịp, insight
test('forecast: cần đủ ngày học; khoảng nhanh <= có thể <= chậm; không phải một ngày duy nhất', () => {
  const few = forecastCompletion({ remainingMin: 600, minutesByDay: { [TODAY]: 60, [addDays(TODAY, -1)]: 50 }, today: TODAY });
  assert.equal(few.state, 'insufficient');
  const minutesByDay: Record<string, number> = {};
  [20, 40, 60, 60, 90, 30, 45].forEach((m, i) => (minutesByDay[addDays(TODAY, -i * 2)] = m));
  const f = forecastCompletion({ remainingMin: 1200, minutesByDay, today: TODAY });
  assert.equal(f.state, 'ok');
  if (f.state === 'ok') {
    assert.ok(f.fastest <= f.likely && f.likely <= f.slowest);
    assert.notEqual(f.fastest, f.slowest);
    assert.ok(forecastCopy(f).includes('nhanh nhất'));
  }
  assert.equal(forecastCompletion({ remainingMin: 0, minutesByDay, today: TODAY }).state, 'done');
});

test('weeklyRhythm: đếm ngày học mỗi tuần, ngày nghỉ hạ mục tiêu, không có khái niệm chuỗi', () => {
  const mins: Record<string, number> = { '2026-11-16': 40, '2026-11-17': 5, '2026-11-18': 30, '2026-11-09': 45 };
  const r = weeklyRhythm(mins, new Set(['2026-11-20', '2026-11-21']), '2026-11-18', 2, 5);
  assert.equal(r.length, 2);
  assert.equal(r[1].daysStudied, 2); // 17/11 chỉ 5 phút nên không tính
  assert.equal(r[1].target, 5);
  assert.equal(r[1].partial, true);
  assert.equal(r[0].daysStudied, 1);
  assert.ok(!('streak' in r[0]));
  const restHeavy = weeklyRhythm({}, new Set(['2026-11-16', '2026-11-17', '2026-11-18']), '2026-11-18', 1, 5);
  assert.equal(restHeavy[0].target, 4);
});

test('insights: yieldFactor dùng trung vị và cần đủ mẫu', () => {
  const nowMs = new Date(2026, 10, 16, 20, 0).getTime();
  const mk = (ratio: number, d: number) => entry(addDays(TODAY, -d), { planned_seconds: 3000, duration_seconds: Math.round(3000 * ratio) });
  assert.equal(yieldFactor([mk(1, 1), mk(0.8, 2), mk(0.7, 3), mk(0.6, 4)], nowMs), null);
  const five = [mk(1, 1), mk(0.8, 2), mk(0.7, 3), mk(0.6, 4), mk(0.2, 5)];
  assert.equal(yieldFactor(five, nowMs), 0.7);
  assert.equal(median([1, 3, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test('insights: khung giờ chỉ đáng tin khi đủ số phiên và đủ số tuần', () => {
  const few = [entry(TODAY), entry(addDays(TODAY, -1))];
  assert.equal(partStats(few).reliable, false);
  const many: TimeEntry[] = [];
  for (let i = 0; i < 40; i++) {
    const day = addDays(TODAY, -i);
    many.push(entry(day, { started_at: new Date(`${day}T${i % 2 ? '08' : '20'}:00:00`).toISOString(), outcome: i % 4 === 0 ? 'wandering' : 'done' }));
  }
  const ps = partStats(many);
  assert.equal(ps.reliable, true);
  assert.ok(ps.parts.length >= 2);
  const counts = outcomeCounts(many);
  assert.equal(counts.rated, 40);
  const obs = observations({ entries: many, nowMs: new Date(2026, 10, 16, 20, 0).getTime(), daysThisWeek: 3, targetDays: 5 });
  assert.ok(obs.length >= 1 && obs.length <= 3);
});

// ---------------------------------------------------------------- Câu chữ
test('copy: không có từ gây áy náy trong câu chữ của engine', () => {
  const plan = planWeek(input({ targets: { school: 600, ielts: 600, math: 3600, review: 300 } }));
  const texts: string[] = [];
  for (const status of ['empty', 'done', 'ok', 'tight', 'over'] as const) {
    const f = { ...assess(plan, true), status };
    const c = feasibilityCopy(f);
    texts.push(c.title, c.body);
  }
  texts.push(forecastCopy({ state: 'insufficient', studyDays: 1, needed: 3 }), forecastCopy({ state: 'ok', studyDays: 5, fastest: '2026-12-01', likely: '2026-12-10', slowest: '2026-12-30', capped: false }));
  for (const t of texts) for (const w of BANNED_WORDS) assert.ok(!t.toLowerCase().includes(w), `"${w}" trong: ${t}`);
});

test('copy: quét toàn bộ mã nguồn giao diện tìm từ cấm', () => {
  const root = new URL('..', import.meta.url);
  const files = (readdirSync(root, { recursive: true }) as string[]).filter(
    (f) => /\.(tsx?|css)$/.test(f) && !/\.test\.ts$/.test(f) && !f.endsWith('engine/copy.ts'),
  );
  assert.ok(files.length > 5);
  for (const f of files) {
    const text = readFileSync(new URL(f, root), 'utf8').toLowerCase();
    for (const w of BANNED_WORDS) assert.ok(!text.includes(w), `"${w}" trong ${f}`);
  }
});

test('toISODate/addDays quanh ranh giới tháng', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(toISODate(new Date(2026, 0, 5)), '2026-01-05');
});

// ---------------------------------------------------------------- Nhìn lại tuần
import { adjustTargets, reviewCopy, reviewWeek } from './review.ts';

test('review: tỷ lệ cắt ở mức mục tiêu từng lĩnh vực, bỏ qua lĩnh vực chưa đặt mục tiêu', () => {
  const r = reviewWeek({ a: 600, b: 300, c: 0 }, { a: 900, b: 60, c: 500 }, ['a', 'b', 'c']);
  assert.ok(r);
  assert.equal(r?.rows.length, 2);
  assert.equal(r?.doneTotal, 660); // a bị cắt ở 600, b là 60
  assert.equal(Math.round((r?.ratio ?? 0) * 100), 73);
  assert.equal(reviewWeek({ a: 0 }, {}, ['a']), null);
});

test('review: điều chỉnh mục tiêu làm tròn 15 phút, giữ nguyên số 0, không có chữ gây áy náy', () => {
  assert.deepEqual(adjustTargets({ a: 600, b: 60, c: 0 }, 0.9), { a: 540, b: 60, c: 0 });
  assert.deepEqual(adjustTargets({ a: 100 }, 1.1), { a: 105 });
  for (const ratio of [1.2, 0.8, 0.4]) {
    const c = reviewCopy({ rows: [], targetTotal: 100, doneTotal: ratio * 100, ratio });
    for (const w of BANNED_WORDS) assert.ok(!(c.title + c.body).toLowerCase().includes(w), `từ cấm: ${w}`);
  }
  assert.equal(reviewCopy({ rows: [], targetTotal: 10, doneTotal: 3, ratio: 0.3 }).suggestion, 'lower');
  assert.equal(reviewCopy({ rows: [], targetTotal: 10, doneTotal: 8, ratio: 0.8 }).suggestion, 'keep');
});
