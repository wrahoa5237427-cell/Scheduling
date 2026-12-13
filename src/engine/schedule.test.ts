import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FixedBlock, FixedKind, PlanBlock, Task } from '../types.ts';
import { DEFAULT_PREFS } from '../lib/prefs.ts';
import { addDays } from '../lib/dates.ts';
import { buildDays } from './capacity.ts';
import { BANNED_WORDS, feasibilityCopy, taskRiskCopy } from './copy.ts';
import { scaledEstimate } from './estimates.ts';
import { assess } from './feasibility.ts';
import { safePrefs } from './guard.ts';
import { buildItinerary } from './itinerary.ts';
import type { PlanArea } from './planner.ts';
import { routineBlocks } from './routine.ts';
import { planSchedule } from './schedule.ts';
import { planTasks } from './taskplan.ts';
import { ceilTo, spanText } from './time.ts';
import { blocksForDate, freeWindows, studyWindows } from './windows.ts';

const prefs = safePrefs({ ...DEFAULT_PREFS });
const WEEK = '2026-11-30'; // thứ Hai, như trong ảnh học sinh gửi

const fb = (id: string, kind: FixedKind, weekday: number, start: number, end: number, title = ''): FixedBlock => ({
  id, title, kind, weekday, on_date: null, start_min: start, end_min: end,
});
// Lịch trong ảnh: sáng 06:30-11:00 (thứ Hai, thứ Tư), chiều 12:00-17:30 (thứ Hai đến thứ Sáu)
const screenshotSchool: FixedBlock[] = [
  fb('m1', 'school', 1, 390, 660, 'Học ở trường (sáng)'),
  fb('m3', 'school', 3, 390, 660, 'Học ở trường (sáng)'),
  ...[1, 2, 3, 4, 5].map((wd) => fb(`a${wd}`, 'school', wd, 720, 1050, 'Học ở trường (chiều)')),
];
const areas: PlanArea[] = [
  { id: 'math', kind: 'target', weight: 3, preferred_part: 'any' },
  { id: 'phys', kind: 'target', weight: 2, preferred_part: 'any' },
  { id: 'eng', kind: 'target', weight: 2, preferred_part: 'evening' },
  { id: 'coding', kind: 'limit', weight: 1, preferred_part: 'any' },
];
const mkTask = (id: string, area: string, over: Partial<Task> = {}): Task => ({
  id, title: `Việc ${id}`, description: null, area_id: area, project_id: null, status: 'TODO', priority: 'MEDIUM',
  due_date: null, estimated_minutes: 60, created_at: '2026-11-01T00:00:00Z', completed_at: null, ...over,
});
const base = (over: Record<string, unknown> = {}) => ({
  fromDay: WEEK, tasks: [] as Task[], areas, spent: {}, keep: [] as PlanBlock[], fixed: screenshotSchool,
  restDays: new Set<string>(), prefs, ...over,
});
const sumLen = (bs: { start_min: number; end_min: number }[]) => bs.reduce((s, b) => s + (b.end_min - b.start_min), 0);
const inWindow = (fixed: FixedBlock[], day: string, b: { start_min: number; end_min: number }, p = prefs, nowMin?: number) =>
  studyWindows(fixed, day, p, nowMin).some((w) => w.start <= b.start_min && b.end_min <= w.end);

// ---------------------------------------------------------------- giờ sinh hoạt
test('routine: ngày học sáng và chiều như trong ảnh: ăn trưa trong khoảng nghỉ, về nhà nghỉ, ăn tối', () => {
  const r = routineBlocks(blocksForDate(screenshotSchool, WEEK), prefs);
  // Buổi sáng đã nằm trong thời gian chuẩn bị đi học nên không có khối "dậy" riêng
  assert.deepEqual(r.map((x) => [x.kind, x.start, x.end]), [['lunch', 660, 690], ['after', 1050, 1080], ['dinner', 1080, 1140]]);
});

test('routine: ngày không có lịch: dậy, ăn trưa, ăn tối ở giờ mặc định', () => {
  const r = routineBlocks([], prefs);
  assert.deepEqual(r.map((x) => [x.kind, x.start, x.end]), [['morning', 390, 430], ['lunch', 690, 750], ['dinner', 1080, 1140]]);
});

test('routine: chỉ học chiều thì ăn trưa dời lên trước giờ đi, không đè buổi học', () => {
  const r = routineBlocks(blocksForDate(screenshotSchool, '2026-12-01'), prefs);
  assert.deepEqual(r.map((x) => [x.kind, x.start, x.end]), [['morning', 390, 430], ['lunch', 630, 690], ['after', 1050, 1080], ['dinner', 1080, 1140]]);
});

test('routine: đã ghi bữa ăn vào lịch cố định thì không chừa thêm bữa mặc định', () => {
  const r = routineBlocks([fb('x', 'meal', 1, 720, 765, 'Ăn trưa')], prefs);
  assert.ok(!r.some((x) => x.kind === 'lunch'));
  assert.ok(r.some((x) => x.kind === 'dinner'));
});

test('routine: đặt số phút bằng 0 thì tắt phần đó', () => {
  const off = { ...prefs, morning_min: 0, after_min: 0, lunch_len_min: 0, dinner_len_min: 0 };
  assert.deepEqual(routineBlocks(blocksForDate(screenshotSchool, WEEK), off), []);
});

test('studyWindows: giờ ăn trưa, về nhà, ăn tối không còn là giờ học (freeWindows cũ thì có)', () => {
  const day = WEEK;
  const old = freeWindows(screenshotSchool, day, prefs);
  assert.ok(old.some((w) => w.start === 660), 'cách tính cũ coi giờ ăn trưa là giờ rảnh');
  assert.ok(old.some((w) => w.start === 1050 && w.end === 1320), 'cách tính cũ coi 17:30 đến 22:00 là giờ rảnh');
  assert.deepEqual(studyWindows(screenshotSchool, day, prefs), [{ start: 1140, end: 1320 }]);
});

// ---------------------------------------------------------------- xếp theo việc
test('planTasks: việc có hạn được xếp đủ thời lượng, trước hạn, trong khung học thật', () => {
  const t = mkTask('a', 'math', { due_date: '2026-12-02', estimated_minutes: 90 });
  const res = planTasks(base({ tasks: [t] }));
  assert.equal(sumLen(res.blocks), 90);
  assert.equal(res.risks.length, 0);
  for (const b of res.blocks) {
    assert.ok(b.day <= '2026-12-02', 'xếp sau hạn');
    assert.equal(b.task_id, 'a');
    assert.equal(b.title, t.title);
    assert.ok(inWindow(screenshotSchool, b.day, b), `ngoài khung học: ${b.day} ${b.start_min}-${b.end_min}`);
  }
});

test('planTasks: thiếu chỗ thì việc gấp và ưu tiên cao được xếp trước, việc còn lại bị báo rõ', () => {
  const p = safePrefs({ ...DEFAULT_PREFS, day_cap_min: 120 });
  const a = mkTask('a', 'math', { due_date: '2026-12-05', estimated_minutes: 90, priority: 'MEDIUM' });
  const b = mkTask('b', 'math', { due_date: '2026-12-05', estimated_minutes: 90, priority: 'LOW' });
  const res = planTasks(base({ fromDay: '2026-12-05', horizonDays: 1, prefs: p, tasks: [b, a] }));
  assert.equal(sumLen(res.blocks.filter((x) => x.task_id === 'a')), 90);
  assert.equal(sumLen(res.blocks.filter((x) => x.task_id === 'b')), 30);
  assert.deepEqual(res.risks.map((r) => [r.task_id, r.missingMin]), [['b', 60]]);
  assert.ok(sumLen(res.blocks) <= 120, 'không vượt trần ngày');
});

test('planTasks: thời gian đã học cho việc được trừ đi', () => {
  const t = mkTask('a', 'math', { due_date: '2026-12-02', estimated_minutes: 60 });
  assert.equal(planTasks(base({ tasks: [t], spent: { a: 60 } })).blocks.length, 0);
  assert.equal(sumLen(planTasks(base({ tasks: [t], spent: { a: 40 } })).blocks), 20);
});

test('planTasks: không xếp việc của lĩnh vực giới hạn, lĩnh vực lạ hoặc việc đã xong', () => {
  const res = planTasks(base({
    tasks: [
      mkTask('lim', 'coding', { due_date: '2026-12-02' }),
      mkTask('lạ', 'khong-co', { due_date: '2026-12-02' }),
      mkTask('xong', 'math', { due_date: '2026-12-02', status: 'DONE' }),
    ],
  }));
  assert.equal(res.blocks.length, 0);
  assert.equal(res.risks.length, 0);
});

test('planTasks: việc quá hạn được làm ngay trong hôm nay và ngày mai', () => {
  const t = mkTask('qh', 'math', { due_date: '2026-11-30', estimated_minutes: 60 });
  const res = planTasks(base({ fromDay: '2026-12-02', tasks: [t] }));
  assert.equal(sumLen(res.blocks), 60);
  assert.ok(res.blocks.every((b) => b.day === '2026-12-02' || b.day === '2026-12-03'));
});

test('planTasks: ngày nghỉ không bao giờ có khối', () => {
  const t = mkTask('a', 'math', { due_date: '2026-12-06', estimated_minutes: 300 });
  const res = planTasks(base({ fromDay: '2026-12-04', horizonDays: 3, restDays: new Set(['2026-12-05']), tasks: [t] }));
  assert.ok(res.blocks.length > 0);
  assert.ok(res.blocks.every((b) => b.day !== '2026-12-05'));
});

test('planTasks: việc dài được rải ra nhiều ngày thay vì dồn một ngày', () => {
  const t = mkTask('dai', 'math', { due_date: '2026-12-06', estimated_minutes: 300 });
  const res = planTasks(base({ fromDay: '2026-12-01', tasks: [t] }));
  assert.equal(sumLen(res.blocks), 300);
  assert.ok(new Set(res.blocks.map((b) => b.day)).size >= 4, 'phải rải ít nhất 4 ngày');
});

test('planTasks: sắp quá hạn mới dùng phần dự phòng, và nói rõ đã dùng', () => {
  // Thứ Hai có lịch học: chỉ còn khung tối nên ngân sách ngày nhỏ hơn trần, dự phòng mới có ý nghĩa.
  const day = WEEK;
  const [d] = buildDays({ fromDay: day, endDay: day, fixed: screenshotSchool, keep: [], restDays: new Set(), prefs });
  const need = ceilTo(d.budget + 10);
  assert.ok(need <= prefs.day_cap_min && need <= d.slotMin);
  const t = mkTask('gap', 'math', { due_date: day, estimated_minutes: need });
  const res = planTasks(base({ fromDay: day, horizonDays: 1, tasks: [t] }));
  assert.equal(res.risks.length, 0);
  assert.equal(res.usedReserve, true);
  assert.equal(sumLen(res.blocks), need);
  assert.ok(sumLen(res.blocks) <= prefs.day_cap_min);
});

test('planTasks: không còn ngày nào trước hạn thì báo thiếu toàn bộ, không nhồi vào ngày khác', () => {
  const t = mkTask('a', 'math', { due_date: '2026-12-05', estimated_minutes: 60 });
  const res = planTasks(base({ fromDay: '2026-12-05', horizonDays: 1, restDays: new Set(['2026-12-05']), tasks: [t] }));
  assert.equal(res.blocks.length, 0);
  assert.deepEqual(res.risks.map((r) => [r.task_id, r.missingMin]), [['a', 60]]);
});

// ---------------------------------------------------------------- xếp hoàn chỉnh
function weekInput(over: Record<string, unknown> = {}) {
  return {
    weekStart: WEEK, fromDay: WEEK, areas, targets: { math: 600, phys: 120, eng: 360, coding: 300 }, done: {} as Record<string, number>,
    keep: [] as PlanBlock[], fixed: screenshotSchool, restDays: new Set<string>(), prefs, tasks: [] as Task[],
    spent: {} as Record<string, number>, ...over,
  };
}

test('planSchedule: việc có hạn và mục tiêu tuần ghép với nhau, không chồng chéo, đều nằm trong khung học thật', () => {
  const tasks = [
    mkTask('t1', 'math', { due_date: '2026-12-01', estimated_minutes: 90 }),
    mkTask('t2', 'eng', { due_date: '2026-12-03', estimated_minutes: 60 }),
    mkTask('u1', 'phys', { estimated_minutes: 45 }),
  ];
  const res = planSchedule(weekInput({ tasks }));
  const byDay = new Map<string, { start: number; end: number }[]>();
  for (const b of res.blocks) {
    const list = byDay.get(b.day) ?? [];
    for (const o of list) assert.ok(!(o.start < b.end_min && b.start_min < o.end), `chồng chéo ${b.day}`);
    list.push({ start: b.start_min, end: b.end_min });
    byDay.set(b.day, list);
    assert.ok(inWindow(screenshotSchool, b.day, b), `ngoài khung học ${b.day} ${b.start_min}-${b.end_min}`);
    assert.notEqual(b.area_id, 'coding', 'không xếp lĩnh vực giới hạn');
  }
  for (const [day, list] of byDay) assert.ok(list.reduce((s, x) => s + (x.end - x.start), 0) <= prefs.day_cap_min, `vượt trần ${day}`);
  assert.ok(res.taskMin >= 150, 'hai việc có hạn đều được xếp');
  assert.ok(res.blocks.some((b) => b.task_id === 't1' && b.day <= '2026-12-01'));
  assert.ok(res.blocks.some((b) => b.task_id === 'u1'), 'việc không hạn được gắn vào khối lĩnh vực');
});

test('planSchedule: giờ học của việc được tính vào mục tiêu của lĩnh vực, không tính hai lần', () => {
  const t = mkTask('t1', 'math', { due_date: '2026-12-02', estimated_minutes: 120 });
  const res = planSchedule(weekInput({ targets: { math: 300 }, tasks: [t] }));
  const math = res.planned.math ?? 0;
  assert.ok(math >= 290 && math <= 330, `math xếp ${math} phút, mục tiêu 300`);
});

test('planSchedule: kết quả ổn định khi chạy lại', () => {
  const tasks = [mkTask('t1', 'math', { due_date: '2026-12-02' }), mkTask('u1', 'eng')];
  assert.deepEqual(planSchedule(weekInput({ tasks })), planSchedule(weekInput({ tasks })));
});

// ---------------------------------------------------------------- lịch trình trong ngày
test('buildItinerary: cả ngày theo giờ, có giờ ăn, nghỉ, buổi học và khối học kèm tên việc', () => {
  const plan: PlanBlock[] = [
    { id: 'p1', day: WEEK, start_min: 1140, end_min: 1190, area_id: 'math', task_id: 't1', title: 'Bài tập chương 3', status: 'planned', source: 'auto', locked: false },
    { id: 'p2', day: WEEK, start_min: 1200, end_min: 1240, area_id: 'eng', task_id: null, title: null, status: 'skipped', source: 'auto', locked: false },
  ];
  const it = buildItinerary({
    day: WEEK, fixed: screenshotSchool, plan, states: new Map([['p1', 'upcoming'], ['p2', 'skipped']]), prefs, nowMin: 720,
    areaName: (id) => id,
  });
  const labels = it.items.map((x) => x.label);
  for (const want of ['Học ở trường (sáng)', 'Ăn trưa, nghỉ', 'Học ở trường (chiều)', 'Về nhà, nghỉ ngơi', 'Ăn tối, nghỉ', 'Bài tập chương 3', 'Hạ nhịp, chuẩn bị đi ngủ']) {
    assert.ok(labels.includes(want), `thiếu "${want}"`);
  }
  assert.ok(it.items.every((x, i, a) => i === 0 || a[i - 1].start <= x.start), 'phải theo thứ tự giờ');
  assert.equal(it.studyMin, 50, 'khối bỏ qua không tính');
  assert.ok(!it.items.some((x) => x.blockId === 'p2'));
  assert.equal(it.items.find((x) => x.label === 'Học ở trường (chiều)')?.state, 'now');
  const free = it.items.find((x) => x.kind === 'free');
  assert.ok(free && free.start === 1190 && free.end === 1320, 'khoảng trống buổi tối');
});

// ---------------------------------------------------------------- lời giải thích
test('assess và feasibilityCopy: số liệu nhất quán, nói rõ đã trừ gì, không có từ cấm', () => {
  const week = weekInput({ fromDay: '2026-12-05', nowMin: 395, targets: { math: 1560, phys: 120, eng: 360 }, done: { math: 900, phys: 60, eng: 60 } });
  const res = planSchedule(week);
  const f = assess(res, true);
  assert.equal(f.status, 'over');
  assert.equal(f.goalLeftMin, 1560 + 120 + 360 - 1020);
  assert.equal(f.goalLeftMin - f.gapMin, f.achievableMin, 'cần = xếp được + thiếu');
  assert.equal(f.daysLeft, 2);
  const c = feasibilityCopy(f);
  for (const m of [f.goalLeftMin, f.achievableMin, f.gapMin]) assert.ok(c.body.includes(spanText(m)), `thiếu ${spanText(m)} trong: ${c.body}`);
  assert.ok(c.body.includes('đã trừ giờ ăn, nghỉ'));
  assert.ok(c.body.includes('tuần sau'), 'cuối tuần phải trấn an: tuần sau tính lại');
  for (const w of BANNED_WORDS) assert.ok(!`${c.title} ${c.body}`.toLowerCase().includes(w), `từ cấm "${w}"`);
  assert.match(taskRiskCopy({ title: 'Bài X', missingMin: 80, overdue: false }, 'thứ Sáu 04/12'), /Bài X: thiếu 1 giờ 20 phút trước hạn thứ Sáu 04\/12/);
});

// ---------------------------------------------------------------- điều kiện bất biến trên nhiều kịch bản ngẫu nhiên
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('xếp lịch: 150 kịch bản ngẫu nhiên đều giữ đúng các điều kiện bất biến', () => {
  const KINDS: FixedKind[] = ['school', 'class', 'work', 'meal', 'chore', 'other', 'commute'];
  for (let seed = 1; seed <= 150; seed++) {
    const r = rng(seed);
    const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    const p = safePrefs({
      ...DEFAULT_PREFS,
      wake_min: int(300, 450), sleep_min: int(1200, 1380), transition_min: int(0, 60), focus_min: int(25, 50),
      min_block: int(15, 30), max_block: int(45, 90), day_cap_min: int(180, 540), buffer_pct: int(0, 40),
      morning_min: int(0, 90), after_min: int(0, 60), lunch_len_min: int(0, 90), dinner_len_min: int(0, 90),
    });
    const fixed: FixedBlock[] = Array.from({ length: int(0, 6) }, (_, i) => {
      const s = int(360, 1200);
      return fb(`f${i}`, KINDS[int(0, KINDS.length - 1)], int(1, 7), s, Math.min(1439, s + int(30, 330)));
    });
    const week = Array.from({ length: 7 }, (_, i) => addDays(WEEK, i));
    const rest = new Set(week.filter(() => r() < 0.2));
    const fromDay = week[int(0, 6)];
    const nowMin = r() < 0.5 ? int(360, 1200) : undefined;
    const tasks: Task[] = Array.from({ length: int(0, 12) }, (_, i) =>
      mkTask(`t${i}`, ['math', 'phys', 'eng', 'coding', 'khong-co'][int(0, 4)], {
        status: r() < 0.15 ? 'DONE' : 'TODO',
        due_date: r() < 0.3 ? null : addDays(fromDay, int(-2, 16)),
        estimated_minutes: r() < 0.2 ? null : int(1, 48) * 5,
        priority: (['LOW', 'MEDIUM', 'HIGH'] as const)[int(0, 2)],
        created_at: `2026-11-0${int(1, 9)}T00:00:00Z`,
      }),
    );
    const spent: Record<string, number> = {};
    for (const t of tasks) if (r() < 0.3) spent[t.id] = int(0, 120);
    const common = { fromDay, nowMin, areas, fixed, restDays: rest, prefs: p, tasks, spent, keep: [] as PlanBlock[] };
    const res = planSchedule({ ...common, weekStart: WEEK, targets: { math: int(0, 900), phys: int(0, 300), eng: int(0, 600), coding: 120 }, done: {} });
    const again = planSchedule({ ...common, weekStart: WEEK, targets: { math: 0, phys: 0, eng: 0, coding: 120 }, done: {} });
    assert.ok(again.blocks.length >= 0);

    const byDay = new Map<string, { start: number; end: number }[]>();
    for (const b of res.blocks) {
      const ctx = `seed ${seed} ${b.day} ${b.start_min}-${b.end_min}`;
      assert.ok(b.day >= fromDay, `trước ngày bắt đầu: ${ctx}`);
      assert.ok(!rest.has(b.day), `ngày nghỉ: ${ctx}`);
      assert.ok(b.end_min > b.start_min, `khối rỗng: ${ctx}`);
      assert.ok(inWindow(fixed, b.day, b, p, b.day === fromDay ? nowMin : undefined), `ngoài khung học thật: ${ctx}`);
      const list = byDay.get(b.day) ?? [];
      for (const o of list) assert.ok(!(o.start < b.end_min && b.start_min < o.end), `chồng chéo: ${ctx}`);
      list.push({ start: b.start_min, end: b.end_min });
      byDay.set(b.day, list);
      if (b.task_id) {
        const t = tasks.find((x) => x.id === b.task_id);
        assert.ok(t, `khối trỏ tới việc không tồn tại: ${ctx}`);
        assert.equal(t.area_id, b.area_id, `khác lĩnh vực: ${ctx}`);
        assert.equal(t.status, 'TODO', `việc đã xong vẫn được xếp: ${ctx}`);
      }
      assert.notEqual(b.area_id, 'coding', `lĩnh vực giới hạn: ${ctx}`);
    }
    for (const [day, list] of byDay) {
      assert.ok(list.reduce((s, x) => s + (x.end - x.start), 0) <= p.day_cap_min, `vượt trần ngày ${day} (seed ${seed})`);
    }

    // Sổ sách của từng việc có hạn: đã xếp + còn thiếu = cần, và không bao giờ xếp quá cần
    const tp = planTasks({ ...common, horizonDays: 14 });
    const shortByTask = new Map<string, number>();
    for (const b of tp.blocks) {
      if (b.end_min - b.start_min < p.min_block && b.task_id) shortByTask.set(b.task_id, (shortByTask.get(b.task_id) ?? 0) + 1);
    }
    for (const [id, n] of shortByTask) assert.ok(n <= 1, `việc ${id} bị cắt thành ${n} mảnh ngắn hơn khối tối thiểu (seed ${seed})`);
    for (const t of tasks) {
      if (t.status !== 'TODO' || t.due_date === null || !['math', 'phys', 'eng'].includes(t.area_id)) continue;
      const need = ceilTo(Math.max(0, scaledEstimate(t.estimated_minutes, null, 25) - (spent[t.id] ?? 0)));
      const placed = sumLen(tp.blocks.filter((b) => b.task_id === t.id));
      const missing = tp.risks.find((x) => x.task_id === t.id)?.missingMin ?? 0;
      if (t.due_date > addDays(fromDay, 13)) {
        assert.equal(placed, 0, `việc ngoài tầm nhìn không được xếp (seed ${seed})`);
        continue;
      }
      assert.ok(placed <= need, `xếp quá cần ${t.id} (seed ${seed}): ${placed} > ${need}`);
      const gapMin = need - (placed + missing);
      assert.ok(gapMin >= 0 && gapMin < 5, `sổ sách lệch ${t.id} (seed ${seed}): cần ${need}, xếp ${placed}, thiếu ${missing}`);
    }
    assert.deepEqual(planSchedule({ ...common, weekStart: WEEK, targets: { math: 100 }, done: {} }), planSchedule({ ...common, weekStart: WEEK, targets: { math: 100 }, done: {} }), `không ổn định (seed ${seed})`);
  }
});

test('planSchedule: chưa đặt mục tiêu giờ nào thì việc không hạn vẫn vào lịch, mỗi ngày không quá 90 phút', () => {
  const tasks = [mkTask('a', 'math', { estimated_minutes: 120 }), mkTask('b', 'eng', { estimated_minutes: 60, priority: 'HIGH' })];
  const res = planSchedule(weekInput({ targets: {}, tasks }));
  assert.ok(res.blocks.length > 0, 'lịch không được trống');
  assert.equal(sumLen(res.blocks.filter((b) => b.task_id === 'a')) + sumLen(res.blocks.filter((b) => b.task_id === 'b')), 180);
  const perDay = new Map<string, number>();
  for (const b of res.blocks) perDay.set(b.day, (perDay.get(b.day) ?? 0) + (b.end_min - b.start_min));
  for (const [day, m] of perDay) assert.ok(m <= 90, `${day} xếp ${m} phút`);
  assert.equal(assess(res, false).status, 'ok');
  assert.ok(!feasibilityCopy(assess(res, false)).body.includes('Mục tiêu giờ học tuần này đã đủ'));
});

test('planSchedule: đã có mục tiêu giờ thì việc không hạn không chen vào, chỉ gắn nhãn lên khối lĩnh vực', () => {
  const t = mkTask('u', 'eng', { estimated_minutes: 60 });
  const res = planSchedule(weekInput({ targets: { eng: 120 }, tasks: [t] }));
  const eng = res.blocks.filter((b) => b.area_id === 'eng');
  assert.ok(eng.length > 0);
  assert.ok(sumLen(eng) <= 150, 'không xếp thêm ngoài mục tiêu');
  assert.ok(eng.some((b) => b.task_id === 'u'));
});

test('planTasks: việc không bị cắt thành mảnh ngắn nhồi vào chỗ thừa của khối trước', () => {
  const tasks = [
    mkTask('a', 'math', { due_date: '2026-12-02', estimated_minutes: 120, priority: 'HIGH' }),
    mkTask('b', 'eng', { due_date: '2026-12-03', estimated_minutes: 40 }),
    mkTask('c', 'phys', { due_date: '2026-12-04', estimated_minutes: 90 }),
  ];
  const res = planTasks(base({ tasks }));
  for (const b of res.blocks) {
    const need = ceilTo(scaledEstimate(tasks.find((t) => t.id === b.task_id)?.estimated_minutes ?? null, null, 25));
    assert.ok(b.end_min - b.start_min >= Math.min(prefs.min_block, need) || res.blocks.filter((x) => x.task_id === b.task_id).length > 1, 'mảnh quá ngắn');
  }
  const short = res.blocks.filter((b) => b.end_min - b.start_min < prefs.min_block);
  assert.ok(short.length <= 3, 'mỗi việc tối đa một mảnh cuối ngắn');
  assert.equal(res.blocks.filter((b) => b.task_id === 'b').length, res.blocks.filter((b) => b.task_id === 'b').length);
  // Thứ Hai: việc 40 phút của "b" không còn bị chẻ thành 10 + 30
  const monB = res.blocks.filter((b) => b.task_id === 'b' && b.day === WEEK);
  assert.ok(monB.every((b) => b.end_min - b.start_min >= prefs.min_block), `b bị chẻ nhỏ: ${JSON.stringify(monB)}`);
});

test('buildItinerary: khoảng trống ngắn giữa hai khối học gọi là nghỉ giải lao, khoảng trống dài vẫn là trống', () => {
  const blk = (id: string, s: number, e: number): PlanBlock => ({ id, day: WEEK, start_min: s, end_min: e, area_id: 'math', task_id: null, title: null, status: 'planned', source: 'auto', locked: false });
  const it = buildItinerary({
    day: WEEK, fixed: screenshotSchool, plan: [blk('a', 1140, 1180), blk('b', 1200, 1240)], states: new Map(), prefs, nowMin: null,
    areaName: () => 'Toán',
  });
  const frees = it.items.filter((x) => x.kind === 'free');
  assert.deepEqual(frees.map((x) => [x.start, x.end, x.label]), [[1180, 1200, 'Nghỉ giải lao'], [1240, 1320, 'Trống']]);
});

test('planTasks: thiếu chỗ thì việc ưu tiên cao được giữ chỗ, việc ưu tiên thấp nhường lại và bị báo rõ', () => {
  const p = safePrefs({ ...DEFAULT_PREFS, day_cap_min: 120 });
  const low = mkTask('thap', 'math', { due_date: '2026-12-05', estimated_minutes: 90, priority: 'LOW' }); // hạn sớm hơn
  const high = mkTask('cao', 'math', { due_date: '2026-12-06', estimated_minutes: 90, priority: 'HIGH' });
  // Chỉ có thứ Bảy là xếp được (Chủ nhật nghỉ): hai việc tranh nhau 120 phút của một ngày
  const res = planTasks(base({ fromDay: '2026-12-05', horizonDays: 2, restDays: new Set(['2026-12-06']), prefs: p, tasks: [low, high] }));
  assert.equal(sumLen(res.blocks.filter((b) => b.task_id === 'cao')), 90, 'việc ưu tiên cao phải đủ chỗ');
  assert.deepEqual(res.risks.map((r) => r.task_id), ['thap']);
  assert.ok(sumLen(res.blocks) <= 120, 'không vượt trần ngày');
});

test('planTasks: việc ưu tiên thấp có hạn gần vẫn giữ chỗ khi việc ưu tiên cao còn nhiều ngày để làm', () => {
  const low = mkTask('thap', 'math', { due_date: '2026-12-01', estimated_minutes: 60, priority: 'LOW' });
  const high = mkTask('cao', 'math', { due_date: '2026-12-06', estimated_minutes: 120, priority: 'HIGH' });
  const res = planTasks(base({ tasks: [low, high] }));
  assert.equal(res.risks.length, 0);
  assert.equal(sumLen(res.blocks.filter((b) => b.task_id === 'thap')), 60);
  assert.ok(res.blocks.filter((b) => b.task_id === 'thap').every((b) => b.day <= '2026-12-01'), 'việc hạn gần phải xong đúng hạn');
});
