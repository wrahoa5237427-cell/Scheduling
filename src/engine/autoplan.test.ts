import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Area, PlanBlock, Task, TimeEntry } from '../types.ts';
import { DEFAULT_PREFS } from '../lib/prefs.ts';
import { addDays } from '../lib/dates.ts';
import { decideAutoPlan, planSignature } from './autoplan.ts';
import { safePrefs } from './guard.ts';
import { discountMissed, isAutoReplaceable, isMissed, planHorizonEnd, settleCovered } from './missed.ts';
import type { PlanArea } from './planner.ts';
import { planSchedule } from './schedule.ts';

const prefs = safePrefs({ ...DEFAULT_PREFS });
const WEEK = '2026-12-07'; // thứ Hai
const TODAY = '2026-12-11'; // thứ Sáu
const NOW = 600; // 10:00

const blk = (id: string, over: Partial<PlanBlock> = {}): PlanBlock => ({
  id, day: TODAY, start_min: 480, end_min: 540, area_id: 'math', task_id: null, title: null,
  status: 'planned', source: 'auto', locked: false, ...over,
});
const areas: PlanArea[] = [
  { id: 'math', kind: 'target', weight: 3, preferred_part: 'any' },
  { id: 'phys', kind: 'target', weight: 2, preferred_part: 'any' },
];
const sched = (over: Record<string, unknown> = {}) =>
  planSchedule({
    weekStart: WEEK, fromDay: TODAY, nowMin: NOW, areas, targets: { math: 300 }, done: {}, keep: [], fixed: [],
    restDays: new Set<string>(), prefs, tasks: [], spent: {}, ...over,
  } as Parameters<typeof planSchedule>[0]);
const sum = (bs: { start_min: number; end_min: number }[]) => bs.reduce((s, b) => s + (b.end_min - b.start_min), 0);
const fullAreas = areas.map((a) => ({ ...a, name: a.id, color: '#000', sort_order: 0, archived: false })) as unknown as Area[];

// ---------------------------------------------------------------- điều kiện dùng chung
test('isMissed: chỉ khối còn planned, hôm nay, đã qua giờ kết thúc, không phải khối đang chạy timer', () => {
  const b = blk('m');
  assert.equal(isMissed(b, TODAY, 541), true);
  assert.equal(isMissed(b, TODAY, 540), true);
  assert.equal(isMissed(b, TODAY, 539), false);
  assert.equal(isMissed(b, TODAY, 600, 'm'), false, 'đang chạy timer: người học vẫn đang làm');
  assert.equal(isMissed({ ...b, status: 'done' }, TODAY, 600), false);
  assert.equal(isMissed({ ...b, status: 'skipped' }, TODAY, 600), false);
  assert.equal(isMissed({ ...b, day: addDays(TODAY, 1) }, TODAY, 1400), false);
});

test('isAutoReplaceable: chỉ khối tự xếp, chưa khóa, còn planned, trong vùng; không đụng khối đang chạy', () => {
  const end = planHorizonEnd(TODAY, WEEK);
  assert.equal(end, '2026-12-24');
  const ok = blk('a');
  assert.equal(isAutoReplaceable(ok, TODAY, end), true);
  assert.equal(isAutoReplaceable({ ...ok, source: 'manual' }, TODAY, end), false);
  assert.equal(isAutoReplaceable({ ...ok, locked: true }, TODAY, end), false);
  assert.equal(isAutoReplaceable({ ...ok, status: 'done' }, TODAY, end), false);
  assert.equal(isAutoReplaceable({ ...ok, day: '2026-12-10' }, TODAY, end), false);
  assert.equal(isAutoReplaceable({ ...ok, day: '2026-12-25' }, TODAY, end), false);
  assert.equal(isAutoReplaceable(ok, TODAY, end, 'a'), false);
});

test('discountMissed: chỉ đổi bản dùng để tính, khối quá giờ thành skipped, khối chưa tới giờ giữ nguyên', () => {
  const past = blk('p', { source: 'manual' });
  const future = blk('f', { start_min: 700, end_min: 760, source: 'manual' });
  const out = discountMissed([past, future], TODAY, NOW);
  assert.deepEqual(out.map((b) => b.status), ['skipped', 'planned']);
  assert.equal(past.status, 'planned', 'không sửa dữ liệu gốc');
  assert.deepEqual(discountMissed([past], TODAY, undefined).map((b) => b.status), ['planned']);
});

// ---------------------------------------------------------------- (b) khối quá giờ mà chưa làm
test('(b) khối thủ công đã quá giờ mà chưa làm không được tính là đã phủ mục tiêu: phần đó được xếp bù', () => {
  const missed = blk('x', { source: 'manual', locked: true, start_min: 480, end_min: 540 });
  const without = sched();
  const withMissed = sched({ keep: [missed] });
  assert.ok((without.planned.math ?? 0) > 0);
  assert.equal(withMissed.planned.math, without.planned.math);
  // đối chứng: cùng khối nhưng chưa tới giờ thì có phủ một phần mục tiêu
  const future = blk('y', { source: 'manual', locked: true, start_min: 700, end_min: 760 });
  assert.ok((sched({ keep: [future] }).planned.math ?? 0) < (without.planned.math ?? 0));
});

test('(b) khối quá giờ không ăn vào trần giờ học của ngày: hôm nay vẫn xếp bù được đủ', () => {
  const restOthers = new Set([addDays(TODAY, 1), addDays(TODAY, 2)]); // chỉ còn hôm nay để xếp
  const missed = blk('x', { source: 'manual', locked: true, start_min: 480, end_min: 540 });
  const tight = safePrefs({ ...DEFAULT_PREFS, day_cap_min: 120 }); // trần ngày thấp để nó là ràng buộc chặt
  const args = { targets: { math: 5000 }, restDays: restOthers, prefs: tight };
  const without = sum(sched(args).blocks.filter((b) => b.day === TODAY));
  const withMissed = sum(sched({ ...args, keep: [missed] }).blocks.filter((b) => b.day === TODAY));
  assert.ok(without > 0 && without <= 120, `trần 120 phút, được ${without}`);
  assert.equal(withMissed, without, 'khối bỏ lỡ không được ăn vào trần của hôm nay');
});

test('(b) khối bù không bao giờ bắt đầu trước giờ hiện tại và không đè khối đang giữ chỗ', () => {
  const missed = blk('x', { source: 'manual', locked: true, start_min: 480, end_min: 540 });
  const keptLater = blk('k', { source: 'manual', locked: true, start_min: 780, end_min: 840 });
  const r = sched({ keep: [missed, keptLater], targets: { math: 400, phys: 200 } });
  for (const b of r.blocks.filter((x) => x.day === TODAY)) {
    assert.ok(b.start_min >= NOW, `khối bắt đầu ${b.start_min} trước giờ hiện tại`);
    assert.ok(b.end_min <= keptLater.start_min || b.start_min >= keptLater.end_min, 'đè lên khối đã giữ chỗ');
  }
});

test('(b) việc có hạn có khối thủ công đã quá giờ mà chưa làm: việc vẫn được xếp lại, không coi là đã có chỗ', () => {
  const task: Task = {
    id: 't1', title: 'Bài tập', description: null, area_id: 'math', project_id: null, status: 'TODO', priority: 'HIGH',
    due_date: addDays(TODAY, 2), estimated_minutes: 60, created_at: '2026-12-01T00:00:00Z', completed_at: null,
  };
  const missed = blk('x', { source: 'manual', locked: true, task_id: 't1', start_min: 480, end_min: 540 });
  const r = sched({ tasks: [task], keep: [missed], targets: {} });
  assert.ok(sum(r.blocks.filter((b) => b.task_id === 't1')) >= 60, 'việc phải được xếp lại đủ 60 phút');
});

// ---------------------------------------------------------------- (c) mục tiêu tuần còn lại
test('(c) mục tiêu còn lại = mục tiêu − đã học − khối còn chờ làm; khối đã xong không bị trừ hai lần', () => {
  const args = { targets: { math: 300 }, done: { math: 120 } };
  const r0 = sched(args);
  const doneBlock = blk('d', { status: 'done', source: 'manual', start_min: 420, end_min: 480 });
  const r1 = sched({ ...args, keep: [doneBlock] });
  assert.equal(r1.planned.math, r0.planned.math, 'khối đã xong đã nằm trong số phút đã học');
  const later = blk('f', { source: 'manual', locked: true, start_min: 900, end_min: 960 });
  const r2 = sched({ ...args, keep: [doneBlock, later] });
  assert.ok((r2.planned.math ?? 0) < (r0.planned.math ?? 0), 'khối còn chờ làm phủ bớt mục tiêu');
  assert.ok(Math.abs((r0.planned.math ?? 0) - 180) <= 30, `cần xếp khoảng 180 phút, được ${r0.planned.math}`);
});

// ---------------------------------------------------------------- (a), (d) dấu vân tay và vòng lặp
const sigBase = () => ({
  today: TODAY,
  tasks: [] as Task[],
  targets: { math: 300 },
  areas: fullAreas,
  fixed: [],
  restDays: new Set<string>(),
  prefs,
});
const mkTask = (id: string, over: Partial<Task> = {}): Task => ({
  id, title: id, description: null, area_id: 'math', project_id: null, status: 'TODO', priority: 'MEDIUM',
  due_date: null, estimated_minutes: 60, created_at: '2026-12-01T00:00:00Z', completed_at: null, ...over,
});

test('(a) thêm việc, đổi hạn, độ ưu tiên hay mục tiêu thì dấu vân tay đổi; việc đã xong hoặc đổi tiêu đề thì không', () => {
  const s0 = planSignature(sigBase());
  const withTask = planSignature({ ...sigBase(), tasks: [mkTask('a')] });
  assert.notEqual(withTask, s0, 'thêm việc phải làm đổi dấu để lịch được xếp lại');
  const t = mkTask('a');
  assert.notEqual(planSignature({ ...sigBase(), tasks: [{ ...t, due_date: '2026-12-15' }] }), withTask);
  assert.notEqual(planSignature({ ...sigBase(), tasks: [{ ...t, priority: 'HIGH' }] }), withTask);
  assert.notEqual(planSignature({ ...sigBase(), tasks: [t], targets: { math: 360 } }), withTask);
  assert.equal(planSignature({ ...sigBase(), tasks: [{ ...t, title: 'tên khác' }] }), withTask);
  assert.equal(planSignature({ ...sigBase(), tasks: [{ ...t, status: 'DONE' }] }), s0, 'việc xong không ảnh hưởng');
});

test('(d) dấu vân tay không phụ thuộc các khối đã xếp: thay khối không làm đổi dấu', () => {
  // planSignature không nhận plan, nên không thể phụ thuộc; kiểm tra bằng chữ ký hàm: cùng đầu vào, cùng dấu
  assert.equal(planSignature(sigBase()), planSignature(sigBase()));
  assert.equal(planSignature.length, 1);
});

const run = (over: Partial<Parameters<typeof decideAutoPlan>[0]> = {}) =>
  decideAutoPlan({ sig: 's1', last: null, plan: [], today: TODAY, weekStart: WEEK, nowMin: NOW, runningId: null, ...over });

/** Mô phỏng một lần xếp thành công: xóa khối tự xếp được phép thay, rồi lưu dấu. */
const applyReplan = (plan: PlanBlock[], stamp: string): { plan: PlanBlock[]; last: string } => ({
  plan: plan.filter((b) => !isAutoReplaceable(b, TODAY, planHorizonEnd(TODAY, WEEK))),
  last: stamp,
});

test('(d) chưa từng xếp thì xếp một lần, rồi yên', () => {
  const d1 = run();
  assert.equal(d1.run, true);
  assert.equal(d1.reason, 'data');
  assert.equal(run({ last: d1.stamp }).run, false);
});

test('(d) dữ liệu đổi thì xếp lại đúng một lần', () => {
  const d1 = run();
  const d2 = run({ sig: 's2', last: d1.stamp });
  assert.deepEqual([d2.run, d2.reason], [true, 'data']);
  assert.equal(run({ sig: 's2', last: d2.stamp }).run, false);
});

test('(d) khối thủ công hoặc đã khóa quá giờ chỉ gây MỘT lần xếp lại, không lặp vô hạn', () => {
  const pinned = blk('L', { source: 'manual', locked: true });
  let state = { plan: [pinned] as PlanBlock[], last: 's1|' as string | null };
  const d = run({ plan: state.plan, last: state.last });
  assert.deepEqual([d.run, d.reason], [true, 'missed']);
  state = applyReplan(state.plan, d.stamp);
  assert.equal(state.plan.length, 1, 'khối của người dùng được giữ nguyên');
  for (let i = 0; i < 10; i++) assert.equal(run({ plan: state.plan, last: state.last }).run, false, `lần ${i + 1} không được chạy lại`);
});

test('(d) khối tự xếp quá giờ gây xếp lại; sau khi xếp thì hết, không chạy lại', () => {
  const auto = blk('A');
  let state = { plan: [auto] as PlanBlock[], last: 's1|' as string | null };
  const d = run({ plan: state.plan, last: state.last });
  assert.deepEqual([d.run, d.reason], [true, 'missed']);
  state = applyReplan(state.plan, d.stamp);
  assert.equal(state.plan.length, 0);
  assert.equal(run({ plan: state.plan, last: state.last }).run, false);
});

test('(d) thời gian trôi, thêm một khối thủ công quá giờ thì xếp lại thêm đúng một lần nữa', () => {
  const p1 = blk('P1', { source: 'manual', locked: true, start_min: 420, end_min: 480 });
  const p2 = blk('P2', { source: 'manual', locked: true, start_min: 540, end_min: 660 });
  const d1 = run({ plan: [p1], last: 's1|', nowMin: 500 });
  assert.equal(d1.run, true);
  assert.equal(run({ plan: [p1, p2], last: d1.stamp, nowMin: 600 }).run, false, 'P2 chưa qua giờ lúc 10:00');
  const d2 = run({ plan: [p1, p2], last: d1.stamp, nowMin: 700 });
  assert.equal(d2.run, true, 'P2 qua giờ lúc 11:40');
  assert.equal(run({ plan: [p1, p2], last: d2.stamp, nowMin: 800 }).run, false);
});

test('(d) khối đang chạy timer dù đã quá giờ dự kiến không gây xếp lại', () => {
  const running = blk('R', { source: 'manual', locked: true });
  const d = run({ plan: [running], runningId: 'R', last: 's1|' });
  assert.equal(d.run, false);
});

test('(d) dấu cũ không có dấu | vẫn so sánh đúng (không cắt nhầm ký tự)', () => {
  const d = run({ sig: 'abc', last: 'abc' });
  assert.equal(d.run, true, 'khác định dạng thì xếp lại một lần');
  assert.equal(d.reason, 'missed', 'cùng dữ liệu nên không phải do dữ liệu đổi');
});

// ---------------------------------------------------------------- khối được học tự do phủ đủ
const study = (area: string, day: number, h: number, m: number, minutes: number): TimeEntry => {
  const start = new Date(2026, 11, day, h, m);
  return {
    id: `e${day}${h}${m}`, area_id: area, project_id: null, task_id: null, started_at: start.toISOString(),
    ended_at: new Date(start.getTime() + minutes * 60_000).toISOString(), duration_seconds: minutes * 60, outcome: null,
    next_step: null, planned_seconds: null, distractions: 0, tab_leaves: 0, plan_block_id: null, away_seconds: 0,
  } as TimeEntry;
};

test('settleCovered: khối được học tự do phủ từ nửa thời lượng trở lên thì coi là xong, và không còn là khối bỏ sót hay bị xóa khi xếp lại', () => {
  const b = blk('a'); // 08:00 đến 09:00, toán, hôm nay
  const r = settleCovered([b], [study('math', 11, 8, 5, 40)], TODAY);
  assert.deepEqual(r.settledIds, ['a']);
  assert.equal(r.plan[0].status, 'done');
  assert.equal(b.status, 'planned', 'không sửa dữ liệu gốc');
  assert.equal(isMissed(r.plan[0], TODAY, 700), false);
  assert.equal(isAutoReplaceable(r.plan[0], TODAY, planHorizonEnd(TODAY, WEEK)), false);
});

test('settleCovered: phủ chưa tới nửa, sai lĩnh vực, sai ngày hoặc khối ngày khác thì giữ nguyên', () => {
  const b = blk('a');
  assert.deepEqual(settleCovered([b], [study('math', 11, 8, 0, 29)], TODAY).settledIds, [], '29 phút trên 60 là chưa đủ nửa');
  assert.deepEqual(settleCovered([b], [study('math', 11, 8, 0, 30)], TODAY).settledIds, ['a'], 'đúng nửa thì đủ');
  assert.deepEqual(settleCovered([b], [study('phys', 11, 8, 0, 50)], TODAY).settledIds, [], 'khác lĩnh vực');
  assert.deepEqual(settleCovered([b], [study('math', 10, 8, 0, 50)], TODAY).settledIds, [], 'học ngày hôm trước');
  const tomorrow = blk('t', { day: addDays(TODAY, 1) });
  assert.deepEqual(settleCovered([tomorrow], [study('math', 12, 8, 0, 50)], TODAY).settledIds, [], 'chỉ xét khối hôm nay');
  assert.deepEqual(settleCovered([blk('d', { status: 'done' })], [study('math', 11, 8, 0, 50)], TODAY).settledIds, [], 'đã xong rồi thì thôi');
});

test('settleCovered: khối thủ công đã khóa cũng được coi là xong khi đã học đủ, nên không gây xếp lại', () => {
  const pinned = blk('p', { source: 'manual', locked: true });
  const r = settleCovered([pinned], [study('math', 11, 8, 0, 45)], TODAY);
  assert.deepEqual(r.settledIds, ['p']);
  const d = decideAutoPlan({ sig: 's1', last: 's1|', plan: r.plan, today: TODAY, weekStart: WEEK, nowMin: 700, runningId: null });
  assert.equal(d.run, false);
});
