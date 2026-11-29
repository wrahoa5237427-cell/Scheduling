import assert from 'node:assert/strict';
import test from 'node:test';
import type { DayState, DriftDay, DriftLog, Experiment, TimeEntry, Urge } from '../types.ts';
import { DEFAULT_PREFS, normalizePrefs } from '../lib/prefs.ts';
import { addDays } from '../lib/dates.ts';
import { activePlanBlockId, markTabLeave, parseStoredTimer, startTimer } from '../lib/timer.ts';
import {
  DEFAULT_ALTERNATIVES, PAUSE_PROMPTS, alternativesFor, cleanLogs, compareGroups, dayDrift, deviceMinutes, dndGroups,
  driftInsights, groupSessions, guessSource, inRiskWindow, leisureBudget, pausePrompt, phoneGroups, rangeDrift, riskWindow,
  urgeStats, windDown,
} from './drift.ts';
import { evaluateExperiment, planExperimentStart } from './experiments.ts';
import type { ExpData } from './experiments.ts';
import { BANNED_WORDS } from './copy.ts';
import {
  GATE_COPY, METRIC_LABEL, PHONE_LABEL, RISK_COPY, SOURCE_LABEL, TRIGGER_LABEL, URGE_LABEL, WIND_DOWN_COPY, WORTH_LABEL,
  experimentCopy, insightCopy,
} from './scrollcopy.ts';

const TODAY = '2026-11-26'; // thứ Năm
let seq = 0;
const log = (day: string, over: Partial<DriftLog> = {}): DriftLog => ({
  id: `l${seq++}`, day, at_min: 1300, minutes: 30, source: 'feed', trigger: null, worth: null, planned: false, via: 'manual', ...over,
});
const urge = (day: string, over: Partial<Urge> = {}): Urge => ({
  id: `u${seq++}`, day, at_min: 1300, src: 'TikTok', outcome: 'stopped', wait_sec: 10, ...over,
});
const entry = (day: string, over: Partial<TimeEntry> = {}): TimeEntry => ({
  id: `e${seq++}`, area_id: 'a', project_id: null, task_id: null, started_at: new Date(`${day}T20:00:00`).toISOString(),
  ended_at: new Date(`${day}T20:30:00`).toISOString(), duration_seconds: 1800, outcome: 'done', next_step: null,
  planned_seconds: 1800, distractions: 0, tab_leaves: 0, plan_block_id: null, away_seconds: 0, phone_state: null, phone_dnd: false, ...over,
});
const range = (from: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(from, i));
const empty: ExpData = { entries: [], logs: [], days: [], urges: [], dayStates: [] };

// ---------------------------------------------------------------- Làm sạch và tổng hợp
test('cleanLogs: bỏ dòng hỏng, ép số phút và giờ về khoảng hợp lệ', () => {
  const dirty = [
    log(TODAY, { minutes: 5000, at_min: 99999 }),
    log(TODAY, { minutes: 0 }),
    log(TODAY, { minutes: Number.NaN }),
    log('không phải ngày', { minutes: 10 }),
    log(TODAY, { minutes: 12.6, at_min: Number.NaN, source: 'lạ' as never }),
    null as never,
  ];
  const c = cleanLogs(dirty);
  assert.equal(c.length, 2);
  assert.equal(c[0].minutes, 720);
  assert.equal(c[0].at_min, 1439);
  assert.equal(c[1].minutes, 13);
  assert.equal(c[1].at_min, 0);
  assert.equal(c[1].source, 'other');
  assert.deepEqual(cleanLogs(null), []);
});

test('dayDrift: tách phần có hẹn và phần không hẹn trước', () => {
  const d = dayDrift(TODAY, [log(TODAY, { minutes: 20 }), log(TODAY, { minutes: 10, planned: true }), log(addDays(TODAY, -1), { minutes: 99 })]);
  assert.deepEqual(d, { day: TODAY, total: 30, planned: 10, unplanned: 20, count: 2 });
});

test('rangeDrift: tổng, theo loại, theo lý do, phần đã đánh giá, giờ muộn; số ngày bị ép hợp lệ', () => {
  const logs = [
    log('2026-11-24', { minutes: 40, source: 'video', trigger: 'bored', worth: 'not_worth', at_min: 1350 }),
    log('2026-11-25', { minutes: 20, source: 'feed', trigger: 'tired', worth: 'worth', at_min: 600 }),
    log('2026-11-25', { minutes: 10, planned: true, source: 'chat', at_min: 120 }),
  ];
  const r = rangeDrift('2026-11-24', 3, logs);
  assert.equal(r.days.length, 3);
  assert.equal(r.total, 70);
  assert.equal(r.planned, 10);
  assert.equal(r.unplanned, 60);
  assert.equal(r.bySource.video, 40);
  assert.equal(r.byTrigger.none, 10);
  assert.equal(r.rated.minutes, 60);
  assert.equal(r.rated.notWorth, 40);
  assert.equal(r.lateMinutes, 50); // 22:30 và 02:00
  assert.equal(rangeDrift(TODAY, 0, []).days.length, 1);
  assert.equal(rangeDrift(TODAY, 99999, []).days.length, 366);
  assert.equal(rangeDrift(TODAY, Number.NaN, []).days.length, 1);
});

test('deviceMinutes: lấy số liệu điện thoại theo ngày, null nếu chưa nhập hoặc hỏng', () => {
  const days: DriftDay[] = [{ day: TODAY, minutes: 135, pickups: null }, { day: '2026-11-25', minutes: 9999, pickups: 3 }];
  assert.equal(deviceMinutes(TODAY, days), 135);
  assert.equal(deviceMinutes('2026-11-25', days), 1440);
  assert.equal(deviceMinutes('2026-11-20', days), null);
});

test('leisureBudget: tắt khi cap 0 hoặc hỏng; ok, near từ 80%, over khi dùng hết', () => {
  const logs = [log(TODAY, { minutes: 50 })];
  assert.equal(leisureBudget(0, TODAY, logs).state, 'off');
  assert.equal(leisureBudget(Number.NaN, TODAY, logs).state, 'off');
  assert.equal(leisureBudget(-5, TODAY, logs).state, 'off');
  assert.equal(leisureBudget(120, TODAY, logs).state, 'ok');
  assert.equal(leisureBudget(60, TODAY, logs).state, 'near');
  const over = leisureBudget(50, TODAY, logs);
  assert.equal(over.state, 'over');
  assert.equal(over.remaining, 0);
  assert.equal(leisureBudget(90, TODAY, logs).remaining, 40);
});

// ---------------------------------------------------------------- Khung giờ dễ lướt
test('riskWindow: tìm khung 2 giờ tập trung; im lặng khi ít dữ liệu hoặc rải đều', () => {
  const days = range(addDays(TODAY, -9), 10);
  const evening = days.map((d, i) => log(d, { at_min: i % 2 ? 1290 : 1350 })); // 21:30 và 22:30
  const w = riskWindow(evening, [], TODAY);
  assert.ok(w);
  assert.equal(w?.startMin, 1260);
  assert.ok((w?.share ?? 0) >= 0.35);
  assert.equal(inRiskWindow(1300, w), true);
  assert.equal(inRiskWindow(700, w), false);
  assert.equal(riskWindow(evening.slice(0, 6), [], TODAY), null, 'dưới 8 lần');
  const oneDay = Array.from({ length: 12 }, () => log(TODAY, { at_min: 1300 }));
  assert.equal(riskWindow(oneDay, [], TODAY), null, 'dưới 5 ngày khác nhau');
  const spread = days.map((d, i) => log(d, { at_min: (i * 150) % 1440 }));
  assert.equal(riskWindow(spread, [], TODAY), null, 'rải đều cả ngày');
  assert.equal(inRiskWindow(Number.NaN, w), false);
  assert.equal(inRiskWindow(10, null), false);
});

test('riskWindow: bỏ qua lần có hẹn và lần "cần dùng thật"; tính được khung vắt qua nửa đêm', () => {
  const days = range(addDays(TODAY, -9), 10);
  const planned = days.map((d) => log(d, { planned: true, at_min: 1300 }));
  const needed = days.map((d) => urge(d, { outcome: 'needed', at_min: 1300 }));
  assert.equal(riskWindow(planned, needed, TODAY), null);
  const late = days.map((d, i) => urge(d, { at_min: i % 2 ? 1410 : 20 })); // 23:30 và 00:20
  const w = riskWindow([], late, TODAY);
  assert.equal(w?.startMin, 1380);
  assert.equal(inRiskWindow(30, w), true, '00:30 vẫn nằm trong khung 23:00 đến 01:00');
});

// ---------------------------------------------------------------- Hạ nhịp
test('windDown: các trạng thái, giờ ngủ và thời lượng bị ép hợp lệ', () => {
  const p = { ...DEFAULT_PREFS, bed_min: 1380, wind_down_min: 45 }; // hạ nhịp từ 22:15
  assert.equal(windDown(p, 600).state, 'day');
  assert.equal(windDown(p, 1340).state, 'active');
  assert.equal(windDown(p, 1340).minutesToBed, 40);
  assert.equal(windDown(p, 1400).state, 'night');
  assert.equal(windDown(p, 100).state, 'night', 'trước giờ thức dậy');
  assert.equal(windDown({ ...p, wind_down_min: 0 }, 1340).state, 'off');
  assert.equal(windDown({ ...p, bed_min: Number.NaN, wind_down_min: Number.NaN }, 1340).state, 'active');
  assert.equal(windDown(p, Number.NaN).state, 'night');
  assert.equal(windDown({ ...p, bed_min: 5 }, 1100).startMin, 1080 - 45 < 0 ? 0 : 1035, 'giờ ngủ không sớm hơn 18:00');
});

// ---------------------------------------------------------------- Việc thay thế, câu hỏi, đoán loại
test('alternativesFor: xác định, ưu tiên việc tự viết, theo ngày hay đêm, xoay vòng theo seed', () => {
  const day = { ...DEFAULT_PREFS, alternatives: ['Chạy bộ quanh nhà'] };
  const a = alternativesFor(day, 600, 0, 3);
  assert.equal(a.length, 3);
  assert.equal(a[0], 'Chạy bộ quanh nhà');
  assert.deepEqual(a, alternativesFor(day, 600, 0, 3));
  assert.notDeepEqual(alternativesFor(DEFAULT_PREFS, 600, 0, 3), alternativesFor(DEFAULT_PREFS, 600, 1, 3));
  const nightTexts = new Set(DEFAULT_ALTERNATIVES.filter((x) => x.when === 'night').map((x) => x.text));
  const dayTexts = new Set(DEFAULT_ALTERNATIVES.filter((x) => x.when === 'day').map((x) => x.text));
  assert.ok(alternativesFor(DEFAULT_PREFS, 1350, 0, 6).every((t) => !dayTexts.has(t)), 'ban đêm không gợi ý việc ban ngày');
  assert.ok(alternativesFor(DEFAULT_PREFS, 600, 0, 6).every((t) => !nightTexts.has(t)), 'ban ngày không gợi ý việc ban đêm');
  assert.equal(alternativesFor({ ...DEFAULT_PREFS, alternatives: ['', '  '] }, 600, -7, 3).length, 3);
  assert.equal(alternativesFor(DEFAULT_PREFS, 600, Number.NaN, 0).length, 0);
});

test('pausePrompt xoay vòng, chịu được số âm và NaN; guessSource đoán loại từ tên ứng dụng', () => {
  assert.equal(pausePrompt(0), PAUSE_PROMPTS[0]);
  assert.equal(pausePrompt(PAUSE_PROMPTS.length), PAUSE_PROMPTS[0]);
  assert.equal(pausePrompt(-1), PAUSE_PROMPTS[PAUSE_PROMPTS.length - 1]);
  assert.equal(pausePrompt(Number.NaN), PAUSE_PROMPTS[0]);
  assert.equal(guessSource('TikTok'), 'video');
  assert.equal(guessSource('Facebook'), 'feed');
  assert.equal(guessSource('Zalo'), 'chat');
  assert.equal(guessSource('Liên Quân'), 'game');
  assert.equal(guessSource('x'), 'feed');
  assert.equal(guessSource('Excel'), 'other');
  assert.equal(guessSource(null), 'other');
});

test('urgeStats: đếm theo kết quả và theo khoảng ngày; loại lần "cần dùng thật" khỏi số đáng xét', () => {
  const us = [urge(TODAY), urge(TODAY, { outcome: 'alt' }), urge(TODAY, { outcome: 'needed' }), urge(TODAY, { outcome: 'opened' }), urge('2026-10-01')];
  const s = urgeStats(us, addDays(TODAY, -6), 7);
  assert.equal(s.total, 4);
  assert.equal(s.resisted, 2);
  assert.equal(s.considered, 3);
  assert.equal(urgeStats([], TODAY, 7).total, 0);
});

// ---------------------------------------------------------------- Nhận xét
test('driftInsights: không nói gì khi thiếu dữ liệu; có nhận xét khi đủ ngưỡng; tối đa 3', () => {
  assert.deepEqual(driftInsights([], [], TODAY), []);
  assert.deepEqual(driftInsights([log(TODAY)], [], TODAY), []);
  const lastWeek = range(addDays(TODAY, -13), 7).map((d) => log(d, { minutes: 60, trigger: 'bored', worth: 'not_worth', at_min: 1330 }));
  const thisWeek = range(addDays(TODAY, -6), 7).map((d) => log(d, { minutes: 30, trigger: 'bored', worth: 'not_worth', at_min: 1330 }));
  const us = range(addDays(TODAY, -6), 7).map((d) => urge(d));
  const out = driftInsights([...lastWeek, ...thisWeek], us, TODAY);
  assert.ok(out.length >= 1 && out.length <= 3);
  assert.equal(out[0].kind, 'week_change');
  for (const i of out) assert.ok(insightCopy(i).length > 10);
  const same = driftInsights(
    [...range(addDays(TODAY, -13), 7), ...range(addDays(TODAY, -6), 7)].map((d) => log(d, { minutes: 30, at_min: 600 })),
    [],
    TODAY,
  );
  assert.equal(same.filter((i) => i.kind === 'week_change').length, 0, 'thay đổi dưới 15% thì im lặng');
});

// ---------------------------------------------------------------- So sánh các phiên học
test('groupSessions: bỏ phiên ngắn; compareGroups chỉ tin khi hai nhóm cùng đủ phiên', () => {
  const es = [
    ...Array.from({ length: 9 }, (_, i) => entry(addDays(TODAY, -i), { phone_state: 'other_room', distractions: 1 })),
    ...Array.from({ length: 9 }, (_, i) => entry(addDays(TODAY, -i), { phone_state: 'near', distractions: 3 })),
    entry(TODAY, { phone_state: 'near', duration_seconds: 120 }),
    entry(TODAY, { phone_state: null }),
  ];
  const g = phoneGroups(es);
  assert.equal(g.length, 2);
  const near = g.find((x) => x.key === 'near');
  const far = g.find((x) => x.key === 'other_room');
  assert.equal(near?.sessions, 9);
  assert.ok((near?.wanderPerHour ?? 0) > (far?.wanderPerHour ?? 99));
  assert.equal(compareGroups(g).reliable, true);
  const few = phoneGroups(es.slice(0, 12));
  assert.equal(compareGroups(few).reliable, false);
  assert.ok(compareGroups(few).missing > 0);
  assert.equal(groupSessions([], () => 'x').length, 0);
});

test('dndGroups: chỉ xét phiên đã khai vị trí điện thoại', () => {
  const es = [entry(TODAY, { phone_state: 'bag', phone_dnd: true }), entry(TODAY, { phone_state: 'bag', phone_dnd: false }), entry(TODAY, { phone_state: null, phone_dnd: false })];
  const g = dndGroups(es);
  assert.equal(g.reduce((s, x) => s + x.sessions, 0), 2);
});

// ---------------------------------------------------------------- Thử nghiệm bản thân
const exp = (over: Partial<Experiment> = {}): Pick<Experiment, 'metric' | 'start_day' | 'days' | 'baseline_days'> => ({
  metric: 'unplanned_min', start_day: '2026-11-19', days: 7, baseline_days: 7, ...over,
});
const dailyLogs = (days: string[], minutes: number): DriftLog[] => days.map((d) => log(d, { minutes }));

test('evaluateExperiment: tốt hơn, tệ hơn, không khác biệt (chỉ số theo ngày)', () => {
  const base = range('2026-11-12', 7);
  const trial = range('2026-11-19', 7);
  const better = evaluateExperiment(exp(), TODAY, { ...empty, logs: [...dailyLogs(base, 60), ...dailyLogs(trial, 30)] });
  assert.equal(better.state, 'complete');
  assert.equal(better.verdict, 'better');
  assert.equal(better.provisional, false);
  assert.ok((better.change ?? 0) <= -0.2);
  const worse = evaluateExperiment(exp(), TODAY, { ...empty, logs: [...dailyLogs(base, 30), ...dailyLogs(trial, 60)] });
  assert.equal(worse.verdict, 'worse');
  const similar = evaluateExperiment(exp(), TODAY, { ...empty, logs: [...dailyLogs(base, 30), ...dailyLogs(trial, 32)] });
  assert.equal(similar.verdict, 'similar');
  const tiny = evaluateExperiment(exp(), TODAY, { ...empty, logs: [...dailyLogs(base, 12), ...dailyLogs(trial, 6)] });
  assert.equal(tiny.verdict, 'similar', 'giảm 50% nhưng chỉ 6 phút mỗi ngày thì chưa đáng kể');
});

test('evaluateExperiment: thiếu dữ liệu thì nói rõ thiếu bên nào, bao nhiêu', () => {
  const noBase = evaluateExperiment(exp(), TODAY, { ...empty, logs: dailyLogs(range('2026-11-19', 7), 30) });
  assert.equal(noBase.verdict, 'insufficient');
  assert.equal(noBase.missing?.phase, 'baseline');
  assert.equal(noBase.missing?.count, 5);
  const mid = evaluateExperiment(exp({ start_day: '2026-11-24' }), TODAY, { ...empty, logs: [...dailyLogs(range('2026-11-17', 7), 40), ...dailyLogs(range('2026-11-24', 3), 20)] });
  assert.equal(mid.state, 'running');
  assert.equal(mid.dayNumber, 3);
  assert.equal(mid.provisional, true);
  assert.equal(mid.missing?.phase, 'trial');
  assert.equal(mid.missing?.count, 2);
  const waiting = evaluateExperiment(exp({ start_day: '2026-11-29' }), TODAY, { ...empty, logs: dailyLogs(range('2026-11-22', 5), 40) });
  assert.equal(waiting.state, 'waiting');
  assert.equal(waiting.dayNumber, 0);
  assert.equal(waiting.verdict, 'insufficient');
});

test('evaluateExperiment: kết quả tạm thời khi đủ dữ liệu giữa chừng; đối chiếu bằng 0; chỉ số theo phiên', () => {
  const half = evaluateExperiment(exp({ start_day: '2026-11-21' }), TODAY, {
    ...empty,
    logs: [...dailyLogs(range('2026-11-14', 7), 60), ...dailyLogs(range('2026-11-21', 6), 20)],
  });
  assert.equal(half.state, 'running');
  assert.equal(half.verdict, 'better');
  assert.equal(half.provisional, true);
  const zero = evaluateExperiment(exp(), TODAY, { ...empty, logs: [...dailyLogs(range('2026-11-12', 7), 0.4), ...dailyLogs(range('2026-11-19', 7), 40)] });
  assert.equal(zero.verdict, 'insufficient', 'phút làm tròn về 0 bị bỏ nên không đủ ngày');
  const baseZero = evaluateExperiment(exp(), TODAY, {
    ...empty,
    entries: range('2026-11-12', 7).map((d) => entry(d)),
    logs: dailyLogs(range('2026-11-19', 7), 40),
  });
  assert.equal(baseZero.verdict, 'worse', 'đối chiếu 0 phút, giai đoạn thử 40 phút');

  const sessions = (days: string[], wander: number) => days.flatMap((d) => [entry(d, { distractions: wander }), entry(d, { distractions: wander })]);
  const wp = evaluateExperiment(exp({ metric: 'wander_per_hour' }), TODAY, {
    ...empty,
    entries: [...sessions(range('2026-11-12', 4), 4), ...sessions(range('2026-11-19', 4), 1)],
  });
  assert.equal(wp.verdict, 'better');
  const dr = evaluateExperiment(exp({ metric: 'done_rate' }), TODAY, {
    ...empty,
    entries: [...sessions(range('2026-11-12', 4), 0).map((e) => ({ ...e, outcome: 'wandering' as const })), ...sessions(range('2026-11-19', 4), 0)],
  });
  assert.equal(dr.verdict, 'better');
  assert.ok((dr.change ?? 0) >= 0.1);
});

test('evaluateExperiment: cảnh báo lệch cuối tuần giữa hai giai đoạn', () => {
  const trialWeekdays = ['2026-11-19', '2026-11-20', '2026-11-23', '2026-11-24', '2026-11-25'];
  const r = evaluateExperiment(exp(), TODAY, { ...empty, logs: [...dailyLogs(range('2026-11-12', 7), 60), ...dailyLogs(trialWeekdays, 30)] });
  assert.equal(r.verdict, 'better');
  assert.equal(r.weekendSkew, true);
});

test('planExperimentStart: đủ dữ liệu thì bắt đầu ngay, thiếu thì hẹn ngày bắt đầu', () => {
  const ready = planExperimentStart('unplanned_min', TODAY, 7, { ...empty, logs: dailyLogs(range('2026-11-19', 7), 30) });
  assert.equal(ready.waitDays, 0);
  assert.equal(ready.startDay, TODAY);
  const some = planExperimentStart('unplanned_min', TODAY, 7, { ...empty, logs: dailyLogs(range('2026-11-24', 2), 30) });
  assert.equal(some.waitDays, 3);
  assert.equal(some.startDay, '2026-11-29');
  const none = planExperimentStart('device_min', TODAY, 7, empty);
  assert.equal(none.waitDays, 5);
  const sess = planExperimentStart('wander_per_hour', TODAY, 7, empty);
  assert.ok(sess.waitDays >= 1 && sess.waitDays <= 7);
  const ds: DayState = { day: TODAY, energy: null, rest: false, closed_at: new Date().toISOString(), next_step: null };
  assert.equal(planExperimentStart('unplanned_min', TODAY, 7, { ...empty, dayStates: [ds] }).have, 0, 'hôm nay không nằm trong giai đoạn đối chiếu');
});

// ---------------------------------------------------------------- Thiết lập và timer
test('normalizePrefs: trường mới bị ép về khoảng hợp lệ, không bao giờ ném lỗi', () => {
  const d = normalizePrefs({});
  assert.equal(d.leisure_cap_min, 90);
  assert.equal(d.gate_wait_sec, 10);
  assert.deepEqual(d.alternatives, []);
  const p = normalizePrefs({
    leisure_cap_min: 99999, bed_min: 3, wind_down_min: -9, gate_wait_sec: 1, urge_plan: 'x'.repeat(500),
    alternatives: ['a', 'a', '', 5, 'b', 'c', 'd', 'e', 'f', 'g'], env_done: 'sai',
  });
  assert.equal(p.leisure_cap_min, 600);
  assert.equal(p.bed_min, 1080);
  assert.equal(p.wind_down_min, 0);
  assert.equal(p.gate_wait_sec, 3);
  assert.equal(p.urge_plan.length, 160);
  assert.deepEqual(p.alternatives, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(p.env_done, []);
  assert.doesNotThrow(() => normalizePrefs(null));
  assert.doesNotThrow(() => normalizePrefs('chuỗi'));
});

test('timer: ghi số giây rời tab; đọc được timer lưu từ bản cũ; lấy mã khối đang học', () => {
  const t0 = startTimer({ area_id: 'a', project_id: null, task_id: null, plan_block_id: 'pb1', title: null, cue: null, plannedSeconds: 600, phone_state: 'bag', phone_dnd: true }, 1000);
  assert.equal(t0.phone_state, 'bag');
  assert.equal(t0.awaySeconds, 0);
  const t1 = markTabLeave(markTabLeave(t0, 30), 45.4);
  assert.equal(t1.tabLeaves, 2);
  assert.equal(t1.awaySeconds, 75);
  assert.equal(markTabLeave(t0, Number.NaN).awaySeconds, 0);
  assert.equal(markTabLeave(t0, -5).awaySeconds, 0);
  const { awaySeconds: _a, phone_state: _p, phone_dnd: _d, ...legacy } = t0;
  const parsed = parseStoredTimer(JSON.stringify(legacy));
  assert.ok(parsed);
  assert.equal(parsed?.awaySeconds, 0);
  assert.equal(parsed?.phone_state, null);
  assert.equal(parsed?.phone_dnd, false);
  assert.equal(parseStoredTimer(JSON.stringify({ ...t0, phone_state: 'bay' }))?.phone_state, null);
  assert.equal(activePlanBlockId(JSON.stringify(t0)), 'pb1');
  assert.equal(activePlanBlockId(null), null);
  assert.equal(activePlanBlockId('{hỏng'), null);
});

// ---------------------------------------------------------------- Câu chữ
test('câu chữ lướt vô thức: không có từ gây áy náy, không để trống', () => {
  const texts: string[] = [
    ...Object.values(SOURCE_LABEL), ...Object.values(TRIGGER_LABEL), ...Object.values(WORTH_LABEL), ...Object.values(PHONE_LABEL),
    ...Object.values(URGE_LABEL), ...Object.values(METRIC_LABEL), ...PAUSE_PROMPTS, ...DEFAULT_ALTERNATIVES.map((a) => a.text),
    WIND_DOWN_COPY.title, WIND_DOWN_COPY.body(40), WIND_DOWN_COPY.night, WIND_DOWN_COPY.tomorrowHint,
    RISK_COPY.title, RISK_COPY.body(45, '21:00', '23:00'),
    GATE_COPY.honest, GATE_COPY.timed(10), GATE_COPY.stopped, GATE_COPY.needed, GATE_COPY.opened, GATE_COPY.alt,
  ];
  for (const t of ['bored', 'tired', 'avoid', 'habit', 'notice', 'other'] as const) texts.push(insightCopy({ kind: 'trigger', trigger: t, pct: 50 }));
  texts.push(
    insightCopy({ kind: 'week_change', thisWeek: 60, lastWeek: 120 }), insightCopy({ kind: 'week_change', thisWeek: 120, lastWeek: 60 }),
    insightCopy({ kind: 'late', pct: 60 }), insightCopy({ kind: 'not_worth', pct: 50 }), insightCopy({ kind: 'gate', resisted: 4, considered: 7 }),
  );
  const base = { dayNumber: 3, daysLeft: 4, provisional: true, baseline: 60, trial: 30, change: -0.5, weekendSkew: true, startDay: '2026-11-29', endDay: '2026-12-05' } as const;
  for (const metric of ['unplanned_min', 'device_min', 'wander_per_hour', 'done_rate'] as const) {
    for (const verdict of ['better', 'worse', 'similar', 'insufficient'] as const) {
      for (const state of ['waiting', 'running', 'complete'] as const) {
        for (const missing of [null, { phase: 'baseline' as const, count: 2, unit: 'day' as const }, { phase: 'trial' as const, count: 3, unit: 'session' as const }]) {
          const c = experimentCopy({ ...base, state, verdict, missing }, metric);
          texts.push(c.title, c.body);
        }
      }
    }
  }
  for (const t of texts) {
    assert.ok(t.trim().length > 0);
    for (const w of BANNED_WORDS) assert.ok(!t.toLowerCase().includes(w), `"${w}" trong: ${t}`);
  }
});
