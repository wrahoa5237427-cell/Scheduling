import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FixedBlock, FixedKind, PlanBlock, Prefs, Task, TimeEntry } from '../types.ts';
import { DEFAULT_PREFS } from '../lib/prefs.ts';
import { addDays } from '../lib/dates.ts';
import { reconcileTimer, startTimer, elapsedSeconds } from '../lib/timer.ts';
import { safePrefs } from './guard.ts';
import { layoutColumns, viewRange } from './layout.ts';
import { blockStates, coveredMinutes } from './blocks.ts';
import { estimateBias, scaledEstimate } from './estimates.ts';
import { suggestForBlock } from './assign.ts';
import { spreadBacklog } from './backlog.ts';
import { expandFixed, findConflicts } from './fixed.ts';
import { breakFor, blocksForDate, leadTime, packWindow } from './windows.ts';
import { planWeek } from './planner.ts';
import type { PlanArea } from './planner.ts';
import { buildToday } from './today.ts';
import { isoWeekday } from './time.ts';

const TODAY = '2026-11-16'; // thứ Hai
const NOW = new Date(2026, 10, 16, 9, 0);
function task(id: string, over: Partial<Task> = {}): Task {
  return { id, title: `Việc ${id}`, description: null, area_id: 'math', project_id: null, status: 'TODO', priority: 'MEDIUM', due_date: null, estimated_minutes: 30, created_at: `2026-11-0${(id.length % 9) + 1}T00:00:00Z`, completed_at: null, ...over };
}
function entry(day: string, h: number, min: number, over: Partial<TimeEntry> = {}): TimeEntry {
  const start = new Date(`${day}T${String(h).padStart(2, '0')}:00:00`);
  return { id: `e${day}${h}${Math.random()}`, area_id: 'math', project_id: null, task_id: null, started_at: start.toISOString(), ended_at: new Date(start.getTime() + min * 60000).toISOString(), duration_seconds: min * 60, outcome: 'done', next_step: null, planned_seconds: min * 60, distractions: 0, tab_leaves: 0, plan_block_id: null, ...over };
}
function block(id: string, start: number, end: number, over: Partial<PlanBlock> = {}): PlanBlock {
  return { id, day: TODAY, start_min: start, end_min: end, area_id: 'math', task_id: null, title: null, status: 'planned', source: 'auto', locked: false, ...over };
}

test('safePrefs: dữ liệu rác vẫn cho ra thiết lập hợp lệ, planWeek không bị treo', () => {
  const junk = { ...DEFAULT_PREFS, wake_min: Number.NaN, sleep_min: -5, min_block: 0, max_block: -3, focus_min: Number.POSITIVE_INFINITY, buffer_pct: 999, day_cap_min: 0, transition_min: -1, best_part: 'zzz' as never } as Prefs;
  const s = safePrefs(junk);
  assert.ok(s.min_block >= 5 && s.max_block >= s.min_block && s.sleep_min - s.wake_min >= 120);
  assert.ok(s.buffer_pct <= 60 && s.day_cap_min >= 30 && s.best_part === 'any');
  const t0 = Date.now();
  const r = planWeek({ weekStart: TODAY, fromDay: TODAY, areas: [{ id: 'a', kind: 'target', weight: 2, preferred_part: 'any' }], targets: { a: 2000 }, done: {}, keep: [], fixed: [], restDays: new Set(), prefs: junk });
  assert.ok(Date.now() - t0 < 2000);
  assert.ok(Number.isFinite(r.capacityMin) && r.blocks.every((b) => b.end_min > b.start_min));
});

test('layoutColumns: không chồng thì một cột, chồng nhau thì tách cột, cụm độc lập không ảnh hưởng nhau', () => {
  const items = [{ s: 0, e: 60 }, { s: 60, e: 120 }, { s: 200, e: 300 }, { s: 220, e: 260 }, { s: 250, e: 320 }];
  const p = layoutColumns(items, (x) => ({ start: x.s, end: x.e }));
  assert.deepEqual(p.slice(0, 2).map((x) => [x.col, x.cols]), [[0, 1], [0, 1]]);
  const cluster = p.slice(2);
  assert.equal(new Set(cluster.map((x) => x.cols)).size, 1);
  assert.equal(cluster[0].cols, 3 - 0);
  const cols = cluster.map((x) => x.col);
  assert.equal(new Set(cols).size, cols.length, 'ba khối chồng nhau phải nằm ba cột khác nhau');
  assert.deepEqual(layoutColumns([], () => ({ start: 0, end: 1 })), []);
});

test('viewRange: mở rộng để không ẩn khối ngoài giờ, kẹp trong ngày, luôn rộng ít nhất 4 giờ', () => {
  assert.deepEqual(viewRange({ wake_min: 390, sleep_min: 1320 }, []), { lo: 360, hi: 1320 });
  assert.deepEqual(viewRange({ wake_min: 390, sleep_min: 1320 }, [{ start: 300, end: 360 }, { start: 1300, end: 1400 }]), { lo: 300, hi: 1440 });
  const tiny = viewRange({ wake_min: 600, sleep_min: 660 }, []);
  assert.ok(tiny.hi - tiny.lo >= 240 && tiny.lo >= 0 && tiny.hi <= 1440);
});

test('blockStates: khối được suy ra đã học khi phiên học tự do phủ đủ nửa, khối đã qua chỉ mờ đi', () => {
  const plan = [block('a', 480, 540), block('b', 540, 600), block('c', 600, 660), block('d', 700, 760, { status: 'skipped' }), block('e', 780, 840), block('f', 900, 960, { day: addDays(TODAY, -1) })];
  const entries = [entry(TODAY, 8, 40)]; // 08:00 đến 08:40: phủ 480-520 = 40/60 phút của khối a
  const st = blockStates(plan, entries, TODAY, 9 * 60 + 20);
  assert.equal(st.get('a'), 'done');
  assert.equal(st.get('b'), 'now');
  assert.equal(st.get('c'), 'upcoming');
  assert.equal(st.get('d'), 'skipped');
  assert.equal(st.get('e'), 'upcoming');
  assert.equal(st.get('f'), 'past');
  assert.equal(coveredMinutes(plan[0], [entry(TODAY, 8, 40, { area_id: 'other' })]), 0);
});

test('estimateBias: cần đủ mẫu, dùng trung vị, hiệu chỉnh ước lượng', () => {
  const mk = (i: number, est: number, actualMin: number) => ({ t: task(`t${i}`, { status: 'DONE', estimated_minutes: est }), e: entry(TODAY, 8, actualMin, { task_id: `t${i}` }) });
  const four = [mk(1, 30, 45), mk(2, 30, 40), mk(3, 20, 30), mk(4, 60, 90)];
  assert.equal(estimateBias(four.map((x) => x.t), four.map((x) => x.e)), null);
  const five = [...four, mk(5, 30, 10)];
  const b = estimateBias(five.map((x) => x.t), five.map((x) => x.e));
  assert.equal(b?.samples, 5);
  assert.equal(b?.ratio, 1.5);
  assert.equal(scaledEstimate(30, 1.5), 45);
  assert.equal(scaledEstimate(null, 2), 50);
  assert.equal(scaledEstimate(10, null), 10);
});

test('suggestForBlock: đúng lĩnh vực, quá hạn trước, vừa thời lượng nhưng luôn có ít nhất một việc', () => {
  const tasks = [task('far', { due_date: '2027-03-01' }), task('over', { due_date: '2026-11-10', estimated_minutes: 40 }), task('soon', { due_date: '2026-11-18', estimated_minutes: 30 }), task('other', { area_id: 'ielts' }), task('big', { estimated_minutes: 300 })];
  const r = suggestForBlock({ minutes: 60, areaId: 'math', tasks, today: TODAY, energy: null });
  assert.equal(r[0].id, 'over');
  assert.ok(!r.some((t) => t.id === 'other' || t.id === 'far'));
  assert.ok(r.reduce((s, t) => s + (t.estimated_minutes ?? 25), 0) <= 60 + (r[0].estimated_minutes ?? 0));
  const onlyBig = suggestForBlock({ minutes: 20, areaId: 'math', tasks: [task('big', { estimated_minutes: 300 })], today: TODAY, energy: null });
  assert.equal(onlyBig.length, 1);
  assert.deepEqual(suggestForBlock({ minutes: 60, areaId: 'none', tasks, today: TODAY, energy: null }), []);
  const tired = suggestForBlock({ minutes: 90, areaId: 'math', tasks: [task('a', { estimated_minutes: 60 }), task('b', { estimated_minutes: 10 })], today: TODAY, energy: 'tired' });
  assert.equal(tired[0].id, 'b');
});

test('spreadBacklog: trải theo sức chứa mỗi ngày, bỏ ngày nghỉ, việc dài ở riêng một ngày', () => {
  const tasks = [task('1', { estimated_minutes: 40, due_date: '2026-11-17' }), task('2', { estimated_minutes: 40, due_date: '2026-11-18' }), task('3', { estimated_minutes: 40 }), task('4', { estimated_minutes: 200 }), task('5', { status: 'DONE' })];
  const p = spreadBacklog(tasks, { today: TODAY, perDayMin: 60, restDays: new Set([addDays(TODAY, 1)]) });
  assert.deepEqual(p.days.map((d) => d.day), [TODAY, addDays(TODAY, 2), addDays(TODAY, 3), addDays(TODAY, 4)]);
  assert.deepEqual(p.days.map((d) => d.tasks.map((t) => t.id)), [['1'], ['2'], ['3'], ['4']]);
  assert.equal(p.totalMin, 320);
  assert.deepEqual(spreadBacklog([], { today: TODAY, perDayMin: 60 }).days, []);
  assert.deepEqual(spreadBacklog(tasks, { today: TODAY, perDayMin: 60 }), spreadBacklog(tasks, { today: TODAY, perDayMin: 60 }));
});

test('buildToday: quay lại sau thời gian vắng chỉ hiện phần việc tồn của hôm nay; khối đã học tự do bị bỏ qua; có gợi ý việc', () => {
  const many = Array.from({ length: 9 }, (_, i) => task(`t${i}`, { estimated_minutes: 45, due_date: '2026-11-05' }));
  const returning = buildToday({ now: NOW, today: TODAY, tasks: many, plan: [], fixed: [], dayStates: [], entries: [entry('2026-11-08', 8, 30)], restDays: new Set(), prefs: DEFAULT_PREFS });
  assert.ok(returning.returnNotice && returning.returnNotice.spreadDays > 1);
  assert.ok((returning.primary ? 1 : 0) + returning.list.length <= 3);
  assert.ok(returning.moreCount > 0);
  const plan = [block('a', 480, 540), block('b', 560, 620)];
  const v = buildToday({ now: NOW, today: TODAY, tasks: [task('x', { due_date: TODAY }), task('y', { estimated_minutes: 20 })], plan, fixed: [], dayStates: [], entries: [entry(TODAY, 8, 50)], restDays: new Set(), prefs: DEFAULT_PREFS });
  assert.equal(v.primary?.id, 'b', 'khối a đã được phủ bởi phiên tự do nên bỏ qua');
  assert.ok(v.suggestions.length >= 1);
});

test('expandFixed: nhiều thứ, qua nửa đêm tách hai dòng, một ngày cụ thể, báo lỗi rõ ràng', () => {
  const base = { title: 'Ngủ', kind: 'sleep' as FixedKind, weekdays: [1, 7], date: null, start: 23 * 60, end: 6 * 60 + 30 };
  const rows = expandFixed(base);
  assert.ok(Array.isArray(rows));
  if (Array.isArray(rows)) {
    assert.equal(rows.length, 4);
    assert.ok(rows.some((r) => r.weekday === 1 && r.start_min === 1380 && r.end_min === 1440));
    assert.ok(rows.some((r) => r.weekday === 2 && r.start_min === 0 && r.end_min === 390), 'phần sau nửa đêm của thứ Hai là thứ Ba');
    assert.ok(rows.some((r) => r.weekday === 1 && r.start_min === 0), 'Chủ nhật qua nửa đêm sang thứ Hai');
  }
  const one = expandFixed({ ...base, weekdays: [], date: '2026-12-31' });
  assert.ok(Array.isArray(one) && one.length === 2 && one[1].on_date === '2027-01-01');
  const toMidnight = expandFixed({ ...base, end: 0, weekdays: [3] });
  assert.ok(Array.isArray(toMidnight) && toMidnight.length === 1 && toMidnight[0].end_min === 1440);
  for (const bad of [{ ...base, title: '  ' }, { ...base, end: base.start }, { ...base, weekdays: [], date: null }, { ...base, start: Number.NaN }]) {
    assert.ok('error' in (expandFixed(bad) as object));
  }
});

test('findConflicts: phát hiện trùng việc cố định, thời gian chuẩn bị và khối khác nhưng cho phép lưu', () => {
  const fixed: FixedBlock[] = [{ id: 'f', title: 'Học ở trường', kind: 'school', weekday: 1, on_date: null, start_min: 750, end_min: 1035 }];
  const plan = [block('p', 500, 560)];
  const c = findConflicts({ day: TODAY, start: 700, end: 740, fixed, plan, prefs: { transition_min: 30 } });
  assert.equal(c.length, 1);
  assert.equal(c[0].kind, 'lead');
  assert.equal(findConflicts({ day: TODAY, start: 800, end: 860, fixed, plan, prefs: { transition_min: 30 } })[0].kind, 'fixed');
  assert.equal(findConflicts({ day: TODAY, start: 520, end: 580, fixed, plan, prefs: { transition_min: 30 } })[0].kind, 'plan');
  assert.equal(findConflicts({ day: TODAY, start: 520, end: 580, fixed, plan, prefs: { transition_min: 30 }, ignoreId: 'p' }).length, 0);
  assert.equal(findConflicts({ day: TODAY, start: 100, end: 160, fixed, plan, prefs: { transition_min: 30 } }).length, 0);
});

test('reconcileTimer: phiên bị bỏ quên được tạm dừng ở mốc dự định cộng 10 phút', () => {
  const t = startTimer({ area_id: 'a', project_id: null, task_id: null, plan_block_id: null, title: null, cue: null, plannedSeconds: 1500 }, 0);
  assert.equal(reconcileTimer(t, 30 * 60_000).stale, false);
  const r = reconcileTimer(t, 10 * 3600_000);
  assert.equal(r.stale, true);
  assert.equal(r.timer.runningSince, null);
  assert.equal(elapsedSeconds(r.timer, 99 * 3600_000), 1500 + 600);
  const paused = { ...t, runningSince: null, accumulatedMs: 99 * 3600_000 };
  assert.equal(reconcileTimer(paused, 100 * 3600_000).stale, false);
});

// ---------------------------------------------------------------- Kiểm thử ngẫu nhiên
function rng(seed: number) {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
const KINDS: FixedKind[] = ['school', 'class', 'sleep', 'meal', 'chore', 'commute', 'other'];

test('packWindow: ngẫu nhiên 400 trường hợp, khối hợp lệ, có nghỉ, không tràn', () => {
  const r = rng(11);
  for (let n = 0; n < 400; n++) {
    const min = Math.floor(r() * 60);
    const max = Math.floor(r() * 150);
    const start = Math.floor(r() * 1000);
    const win = { start, end: start + Math.floor(r() * 700) };
    const slots = packWindow(win, { min_block: min, max_block: max });
    const lo = Math.max(5, min);
    const hi = Math.max(lo, max);
    let prev: { end: number; len: number } | null = null;
    for (const s of slots) {
      const len = s.end - s.start;
      assert.ok(len >= lo && len <= hi, `độ dài ${len} ngoài [${lo},${hi}]`);
      assert.ok(s.start >= win.start && s.end <= win.end);
      if (prev) assert.ok(s.start - prev.end >= breakFor(prev.len));
      prev = { end: s.end, len };
    }
  }
});

test('planWeek: ngẫu nhiên 300 kịch bản, mọi bất biến đều đúng và kết quả ổn định', () => {
  const r = rng(2026);
  const ri = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  for (let n = 0; n < 300; n++) {
    const wild = (v: number) => (r() < 0.06 ? Number.NaN : v);
    const prefs = { ...DEFAULT_PREFS, wake_min: wild(ri(0, 700)), sleep_min: wild(ri(600, 1500)), buffer_pct: wild(ri(0, 80)), focus_min: wild(ri(0, 200)), min_block: wild(ri(0, 80)), max_block: wild(ri(0, 220)), day_cap_min: wild(ri(0, 1100)), transition_min: wild(ri(0, 120)), best_part: (['any', 'morning', 'afternoon', 'evening'] as const)[ri(0, 3)] } as Prefs;
    const safe = safePrefs(prefs);
    const fixed: FixedBlock[] = Array.from({ length: ri(0, 8) }, (_, i) => { const s = ri(0, 1300); return { id: `f${i}`, title: 'x', kind: KINDS[ri(0, 6)], weekday: ri(1, 7), on_date: null, start_min: s, end_min: Math.min(1440, s + ri(15, 420)) }; });
    const areas: PlanArea[] = Array.from({ length: ri(1, 6) }, (_, i) => ({ id: `a${i}`, kind: r() < 0.8 ? 'target' : 'limit', weight: ri(1, 3), preferred_part: (['any', 'morning', 'afternoon', 'evening'] as const)[ri(0, 3)] }));
    const targets: Record<string, number> = {}; for (const a of areas) targets[a.id] = r() < 0.15 ? 0 : ri(0, 4000);
    const done: Record<string, number> = {}; for (const a of areas) if (r() < 0.3) done[a.id] = ri(0, 1500);
    const restDays = new Set<string>(); for (let d = 0; d < 7; d++) if (r() < 0.15) restDays.add(addDays(TODAY, d));
    const fromDay = addDays(TODAY, ri(0, 6));
    const nowMin = r() < 0.5 ? ri(0, 1439) : undefined;
    const keep: PlanBlock[] = Array.from({ length: ri(0, 4) }, (_, i) => { const s = ri(0, 1300); return block(`k${i}`, s, Math.min(1440, s + ri(15, 120)), { day: addDays(TODAY, ri(0, 6)), area_id: areas[ri(0, areas.length - 1)].id, status: (['planned', 'done', 'skipped'] as const)[ri(0, 2)] }); });
    const input = { weekStart: TODAY, fromDay, nowMin, areas, targets, done, keep, fixed, restDays, prefs, yieldFactor: r() < 0.3 ? 0.5 + r() * 0.5 : undefined };
    const res = planWeek(input);
    assert.deepEqual(res, planWeek(input), 'kết quả phải ổn định');
    assert.ok(Number.isFinite(res.capacityMin) && Number.isFinite(res.needMin) && res.slackMin >= 0);
    const perDay = new Map<string, { start: number; end: number }[]>();
    const total: Record<string, number> = {};
    for (const b of res.blocks) {
      assert.ok(b.day >= fromDay && b.day <= addDays(TODAY, 6), 'ngoài tuần hoặc quá khứ');
      assert.ok(!restDays.has(b.day), 'đặt vào ngày nghỉ');
      assert.ok(b.start_min >= safe.wake_min && b.end_min <= safe.sleep_min, 'ngoài giờ học');
      if (b.day === fromDay && nowMin !== undefined) assert.ok(b.start_min >= nowMin, 'đặt vào quá khứ trong hôm nay');
      assert.ok(b.end_min - b.start_min >= safe.min_block, 'khối quá ngắn');
      const cur = { start: b.start_min, end: b.end_min };
      const list = perDay.get(b.day) ?? [];
      for (const o of list) assert.ok(!overlaps(o, cur), 'hai khối chồng nhau');
      for (const f of blocksForDate(fixed, b.day)) assert.ok(!overlaps(cur, { start: f.start_min - leadTime(f.kind, safe), end: f.end_min }), 'đè lên việc cố định');
      for (const k of keep) if (k.day === b.day && k.status !== 'skipped') assert.ok(!overlaps(cur, { start: k.start_min, end: k.end_min }), 'đè lên khối đã giữ');
      list.push(cur); perDay.set(b.day, list);
      total[b.area_id] = (total[b.area_id] ?? 0) + (b.end_min - b.start_min);
      const area = areas.find((a) => a.id === b.area_id);
      assert.ok(area && area.kind === 'target' && (targets[area.id] ?? 0) > 0, 'xếp cho lĩnh vực không có mục tiêu');
    }
    for (const [day, list] of perDay) {
      const used = list.reduce((s, w) => s + (w.end - w.start), 0);
      const keptMin = keep.filter((k) => k.day === day && k.status !== 'skipped').reduce((s, k) => s + (k.end_min - k.start_min), 0);
      assert.ok(used <= Math.max(0, safe.day_cap_min - keptMin), `vượt trần ngày ${day}: ${used} > ${safe.day_cap_min} - ${keptMin}`);
    }
    for (const a of areas) {
      assert.ok(res.shortfall[a.id] === undefined || res.shortfall[a.id] >= 0);
      assert.ok((total[a.id] ?? 0) <= Math.ceil((targets[a.id] ?? 0) / 0.5) + safe.max_block, 'xếp nhiều hơn nhu cầu');
    }
    assert.ok(Object.values(total).reduce((s, v) => s + v, 0) <= res.capacityMin + 1);
  }
});

test('isoWeekday khớp với blocksForDate cho cả bảy ngày', () => {
  const fx: FixedBlock[] = [1, 2, 3, 4, 5, 6, 7].map((wd) => ({ id: `w${wd}`, title: 't', kind: 'other' as FixedKind, weekday: wd, on_date: null, start_min: 60, end_min: 120 }));
  for (let d = 0; d < 7; d++) {
    const iso = addDays(TODAY, d);
    const hit = blocksForDate(fx, iso);
    assert.equal(hit.length, 1);
    assert.equal(hit[0].weekday, isoWeekday(iso));
  }
});
