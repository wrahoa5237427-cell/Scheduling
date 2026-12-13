import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DetoxDay, DetoxLevel, DetoxProgram, DetoxTier, DriftDay } from '../types.ts';
import { addDays } from '../lib/dates.ts';
import {
  assessTier, evaluateProgram, effectiveBaseline, isDayComplete, median, moveLevel, optionalTasks, recentMinutes, requiredTasks,
  selfScore, startProgram, supportEmphasis, tierFromMinutes, tierFromSelf, toLevel, weekStrip,
} from './detox.ts';
import {
  EVIDENCE_LABEL, LEVELS, PROTECTED_APPS, SELF_QUESTIONS, SOURCES, TASKS, TIERS, tasksOfLevel,
} from './detoxCatalog.ts';

const TODAY = '2026-12-12';
const range = (from: string, n: number): string[] => Array.from({ length: n }, (_, k) => addDays(from, k));
const drift = (from: string, mins: number[]): DriftDay[] => mins.map((m, k) => ({ day: addDays(from, k), minutes: m, pickups: null }));
const prog = (over: Partial<DetoxProgram> = {}): DetoxProgram => ({
  tier: 'moderate', level: 1, level_since: '2026-12-01', started_on: '2026-12-01', baseline_min: 300, ...over,
});

/** Mọi việc bắt buộc của cấp hiện tại đã làm trong 7 ngày gần nhất (tới hôm nay). */
function okWeek(p: DetoxProgram) {
  const req = requiredTasks(p.level, p.tier);
  const setupIds = req.filter((t) => t.kind === 'setup' && !t.auto).map((t) => t.id);
  const dailyIds = req.filter((t) => t.kind === 'daily' && !t.auto).map((t) => t.id);
  const last7 = range(addDays(TODAY, -6), 7);
  const days: DetoxDay[] = [{ day: p.started_on, done: setupIds, craving: null }];
  for (const d of last7) {
    const existing = days.find((x) => x.day === d);
    if (existing) existing.done = [...existing.done, ...dailyIds];
    else days.push({ day: d, done: dailyIds, craving: null });
  }
  return { days, urgeDays: new Set(last7) };
}
const evalWith = (p: DetoxProgram, mins: number[] | DriftDay[], extra: Partial<ReturnType<typeof okWeek>> = {}) => {
  const base = okWeek(p);
  const dr = typeof mins[0] === 'number' ? drift(addDays(TODAY, -(mins as number[]).length), mins as number[]) : (mins as DriftDay[]);
  return evaluateProgram({ program: p, days: extra.days ?? base.days, drift: dr, urgeDays: extra.urgeDays ?? base.urgeDays, today: TODAY });
};

// ---------------------------------------------------------------- catalog và an toàn
test('mọi nhiệm vụ có nhãn bằng chứng, lý do, lưu ý và ít nhất một nguồn bấm được', () => {
  const ids = new Set<string>();
  for (const t of TASKS) {
    assert.ok(!ids.has(t.id), `trùng mã ${t.id}`);
    ids.add(t.id);
    assert.ok(t.evidence in EVIDENCE_LABEL, `${t.id}: nhãn bằng chứng lạ`);
    assert.ok(t.title.length > 5 && t.how.length > 20 && t.why.length > 40 && t.caveat.length > 10, `${t.id}: thiếu chữ`);
    assert.ok(t.sources.length >= 1, `${t.id}: chưa có nguồn`);
    for (const s of [...t.sources, ...(t.counterSources ?? [])]) {
      const src = SOURCES[s];
      assert.ok(src, `${t.id}: nguồn ${s} không tồn tại`);
      assert.match(src.url, /^https:\/\/\S+$/, `${s}: đường dẫn không hợp lệ`);
      assert.ok(src.cite.length > 10 && src.finding.length > 30, `${s}: thiếu mô tả`);
    }
  }
  for (const l of LEVELS) assert.ok(tasksOfLevel(l).length >= 2, `cấp ${l} cần ít nhất 2 nhiệm vụ`);
});

test('không câu nào dùng cụm "chưa được kiểm chứng" mơ hồ, và không chữ nào gọi người dùng là "nghiện"', () => {
  const texts = [
    ...TASKS.flatMap((t) => [t.title, t.how, t.why, t.caveat, t.counter ?? '']),
    ...Object.values(SOURCES).flatMap((s) => [s.cite, s.finding]),
    ...Object.values(TIERS).flatMap((t) => [t.label, t.blurb]),
    ...SELF_QUESTIONS,
  ];
  for (const x of texts) {
    assert.doesNotMatch(x, /chưa được kiểm chứng/i);
    assert.doesNotMatch(x, /nghiện/i);
  }
});

test('không nhiệm vụ nào gỡ, chặn hay nghỉ hẳn Zalo, Messenger hay YouTube xem video dài', () => {
  const removal = /(gỡ|xóa|chặn|bỏ|nghỉ hẳn|ẩn)/i;
  for (const t of TASKS) {
    for (const sentence of `${t.title}. ${t.how}`.split(/(?<=[.!?])\s+/)) {
      if (!removal.test(sentence) || /giữ/i.test(sentence)) continue;
      for (const app of PROTECTED_APPS) assert.ok(!sentence.toLowerCase().includes(app), `${t.id}: "${sentence}" nhắc tới ${app}`);
      if (/youtube/i.test(sentence)) assert.match(sentence, /(shorts|reels)/i, `${t.id}: YouTube chỉ được nhắc cùng Shorts hoặc Reels`);
    }
  }
  // Đối chứng: người ta CÓ gỡ TikTok ở cấp 3, nên bộ kiểm trên không phải vô hiệu.
  assert.ok(TASKS.some((t) => /gỡ tiktok/i.test(t.how)));
});

test('cấp 4 luôn nhắc người lớn đồng hành, và chỉ nhắm vào mạng xã hội, không phải nhắn tin', () => {
  for (const t of tasksOfLevel(4)) assert.equal(t.needsAdult, true, `${t.id} cần needsAdult`);
  const brk = TASKS.find((t) => t.id === 'sm_break_7');
  assert.ok(brk && /giữ zalo, messenger/i.test(brk.how));
});

test('mỗi mức hỗ trợ có cấu hình hợp lý: mức nhiều đi chậm hơn và ít việc bắt buộc hơn', () => {
  assert.ok(TIERS.heavy.minDaysAtLevel >= TIERS.light.minDaysAtLevel);
  assert.ok(TIERS.heavy.requiredPerLevel < TIERS.light.requiredPerLevel);
  assert.ok(TIERS.light.maxLevel < TIERS.moderate.maxLevel && TIERS.moderate.maxLevel < TIERS.heavy.maxLevel);
  for (const l of LEVELS) {
    assert.equal(requiredTasks(l, 'heavy').length, Math.min(2, tasksOfLevel(l).length));
    assert.equal(requiredTasks(l, 'moderate').length, tasksOfLevel(l).length);
    assert.equal(requiredTasks(l, 'heavy').length + optionalTasks(l, 'heavy').length, tasksOfLevel(l).length);
  }
});

// ---------------------------------------------------------------- phân mức
test('median: số lẻ, số chẵn, rỗng', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});

test('tierFromMinutes theo mốc tạm 180 và 300 phút', () => {
  assert.equal(tierFromMinutes(179), 'light');
  assert.equal(tierFromMinutes(180), 'moderate');
  assert.equal(tierFromMinutes(299), 'moderate');
  assert.equal(tierFromMinutes(300), 'heavy');
});

test('assessTier: đủ 5 ngày số liệu thì dựa vào trung vị, kèm baseline', () => {
  const a = assessTier({ drift: drift('2026-11-28', [200, 220, 210, 190, 230, 205]), today: TODAY });
  assert.deepEqual([a?.tier, a?.basis, a?.baselineMin, a?.dataDays], ['moderate', 'data', 208, 6]);
  const heavy = assessTier({ drift: drift('2026-11-28', [350, 380, 320, 310, 400]), today: TODAY });
  assert.equal(heavy?.tier, 'heavy');
  const light = assessTier({ drift: drift('2026-11-28', [90, 120, 100, 80, 150]), today: TODAY });
  assert.equal(light?.tier, 'light');
});

test('assessTier: ít hơn 5 ngày thì không dùng số liệu; không có câu trả lời thì trả null', () => {
  assert.equal(assessTier({ drift: drift('2026-12-08', [400, 400, 400, 400]), today: TODAY }), null);
  const s = assessTier({ drift: drift('2026-12-08', [400, 400, 400, 400]), today: TODAY, answers: [0, 0, 0, 0, 0] });
  assert.deepEqual([s?.tier, s?.basis, s?.baselineMin], ['light', 'self', null]);
});

test('assessTier: có cả hai thì lấy mức cao hơn (sai về phía thận trọng)', () => {
  const a = assessTier({ drift: drift('2026-11-28', [100, 110, 120, 90, 100]), today: TODAY, answers: [3, 3, 3, 3, 3] });
  assert.deepEqual([a?.tier, a?.basis], ['heavy', 'both']);
  const b = assessTier({ drift: drift('2026-11-28', [350, 360, 340, 330, 350]), today: TODAY, answers: [0, 0, 0, 0, 0] });
  assert.equal(b?.tier, 'heavy');
});

test('không tính hôm nay vào baseline, và chỉ lấy 14 ngày gần nhất', () => {
  const d = [...drift('2026-11-20', [999]), ...drift('2026-12-10', [100, 100]), { day: TODAY, minutes: 999, pickups: null }];
  assert.deepEqual(recentMinutes(d, TODAY), [100, 100]);
});

test('điểm tự đánh giá: cắt giá trị ngoài khoảng, ngưỡng 5 và 10', () => {
  assert.equal(selfScore([9, -4, 3, 3, 3]), 12, '9 bị cắt về 3, -4 về 0');
  assert.equal(tierFromSelf(4), 'light');
  assert.equal(tierFromSelf(5), 'moderate');
  assert.equal(tierFromSelf(10), 'heavy');
});

// ---------------------------------------------------------------- ngày đạt
test('ngày đạt: việc xong một lần giữ nguyên, việc hằng ngày phải tích đúng ngày, việc tự động lấy từ Khoan đã', () => {
  const p = prog();
  const days: DetoxDay[] = [
    { day: '2026-12-01', done: ['notif_batch', 'if_then'], craving: null },
    { day: '2026-12-10', done: ['bed_charge'], craving: null },
  ];
  const urge = new Set(['2026-12-10', '2026-12-11']);
  const ctx = { program: p, days, urgeDays: urge };
  assert.equal(isDayComplete('2026-12-10', ctx), true);
  assert.equal(isDayComplete('2026-12-11', ctx), false, 'thiếu bed_charge dù có Khoan đã');
  assert.equal(isDayComplete('2026-12-12', ctx), false, 'không có Khoan đã');
});

test('việc làm ở chương trình trước không dây sang chương trình mới', () => {
  const p = prog({ started_on: '2026-12-05', level_since: '2026-12-05' });
  const days: DetoxDay[] = [{ day: '2026-12-01', done: ['notif_batch', 'if_then'], craving: null }, { day: '2026-12-10', done: ['bed_charge'], craving: null }];
  assert.equal(isDayComplete('2026-12-10', { program: p, days, urgeDays: new Set(['2026-12-10']) }), false);
});

test('mức nhiều chỉ bắt buộc 2 việc đầu mỗi cấp', () => {
  const p = prog({ tier: 'heavy' });
  const days: DetoxDay[] = [{ day: '2026-12-01', done: ['notif_batch'], craving: null }, { day: '2026-12-10', done: ['bed_charge'], craving: null }];
  assert.equal(isDayComplete('2026-12-10', { program: p, days, urgeDays: new Set() }), true, 'không cần Khoan đã hay kế hoạch nếu-thì');
});

// ---------------------------------------------------------------- xét cấp
test('lên cấp: đủ 5/7 ngày đạt, ít nhất 7 ngày ở cấp, và số phút giảm từ 20% so với baseline', () => {
  const e = evalWith(prog(), [220, 230, 210, 240, 225, 215, 220]);
  assert.deepEqual([e.action, e.nextLevel], ['advance', 2]);
  assert.equal(e.stats.baselineMin, 300);
  assert.equal(e.stats.reductionPct, 27);
});

test('đúng ngưỡng 20% thì lên cấp, thiếu một chút thì giữ cấp', () => {
  assert.equal(evalWith(prog(), [240, 240, 240, 240, 240, 240, 240]).action, 'advance');
  const e = evalWith(prog(), [241, 241, 241, 241, 241, 241, 241]);
  assert.equal(e.action, 'hold');
  assert.match(e.headline, /chưa giảm tới 20%/);
});

test('việc đã làm đủ nhưng số phút không giảm thì giữ cấp, không đẩy người dùng đi tiếp', () => {
  const e = evalWith(prog(), [310, 300, 290, 305, 300, 295, 300]);
  assert.equal(e.action, 'hold');
  assert.equal(e.nextLevel, null);
});

test('chưa đủ ngày đạt: giữ cấp và nói rõ còn thiếu bao nhiêu', () => {
  const p = prog();
  const base = okWeek(p);
  const thin = base.days.map((d) => (d.day === p.started_on ? d : { ...d, done: d.day >= '2026-12-09' ? d.done : [] }));
  const e = evalWith(p, [200, 200, 200, 200, 200, 200, 200], { days: thin });
  assert.equal(e.action, 'hold');
  assert.equal(e.stats.doneDays, 4);
  assert.match(e.detail, /4 trong 7/);
});

test('vừa vào cấp thì chưa xét: cần đủ số ngày tối thiểu của mức hỗ trợ', () => {
  const p = prog({ level_since: '2026-12-09' }); // 4 ngày ở cấp (9, 10, 11, 12)
  const e = evalWith(p, [100, 100, 100, 100, 100, 100, 100]);
  assert.equal(e.action, 'hold');
  assert.equal(e.stats.eligibleDays, 4);
  assert.match(e.detail, /thêm 3 ngày/);
});

test('mức nhẹ đi nhanh hơn: 5 ngày đủ để xét, trong khi mức vừa phải đủ 7', () => {
  const light = prog({ tier: 'light', level_since: '2026-12-08' });
  const moderate = prog({ tier: 'moderate', level_since: '2026-12-08' });
  const mins = [200, 200, 200, 200, 200, 200, 200];
  assert.equal(evalWith(light, mins).action, 'advance');
  assert.equal(evalWith(moderate, mins).action, 'hold');
});

test('thiếu số liệu: cần ít nhất 4 ngày có số phút trong 7 ngày gần nhất', () => {
  assert.equal(evalWith(prog(), [200, 200, 200]).action, 'need_data');
  assert.equal(evalWith(prog(), [200, 200, 200, 200]).action, 'advance');
});

test('chưa có baseline: lấy trung vị 7 ngày đầu nếu có đủ 5 ngày, nếu không thì cần thêm số liệu', () => {
  const p = prog({ baseline_min: null, started_on: '2026-12-01', level_since: '2026-12-01' });
  const first = drift('2026-12-01', [300, 320, 280, 310, 290]);
  assert.equal(effectiveBaseline(p, first), 300);
  assert.equal(effectiveBaseline(p, first.slice(0, 4)), null);
  const later = drift('2026-12-05', [200, 210, 190, 205, 200, 195, 200]);
  const all = [...first, ...later];
  assert.equal(evalWith(p, all).action, 'advance');
  assert.equal(evalWith(p, later).action, 'need_data');
});

test('lùi nhẹ: hai ngày liền vượt baseline 50% (trong cấp hiện tại) thì đề xuất lùi một cấp', () => {
  const p = prog({ level: 2, level_since: '2026-12-05' });
  const d = [...drift('2026-12-05', [250, 250, 250, 250, 250, 250]), { day: '2026-12-11', minutes: 460, pickups: null }, { day: TODAY, minutes: 470, pickups: null }];
  const e = evalWith(p, d);
  assert.deepEqual([e.action, e.nextLevel], ['back', 1]);
  assert.match(e.detail, /bạn có thể lùi/i);
});

test('lùi nhẹ cũng đúng với cặp hôm qua và hôm kia; đúng ngưỡng 150% mới tính', () => {
  const p = prog({ level: 3, level_since: '2026-12-05' });
  const d = [...drift('2026-12-05', [250, 250, 250, 250, 250]), { day: '2026-12-10', minutes: 450, pickups: null }, { day: '2026-12-11', minutes: 450, pickups: null }];
  assert.equal(evalWith(p, d).action, 'back');
  const d2 = d.map((x) => (x.day === '2026-12-11' ? { ...x, minutes: 449 } : x));
  assert.notEqual(evalWith(p, d2).action, 'back');
});

test('không lùi nếu hai ngày cao đã qua (không phải hôm nay hay hôm qua), hoặc không liền nhau, hoặc nằm trước khi vào cấp này', () => {
  const p = prog({ level: 2, level_since: '2026-12-05' });
  const old = [...drift('2026-12-05', [250]), { day: '2026-12-07', minutes: 480, pickups: null }, { day: '2026-12-08', minutes: 480, pickups: null }, ...drift('2026-12-09', [250, 250, 250])];
  assert.notEqual(evalWith(p, old).action, 'back');
  const gap = [{ day: '2026-12-10', minutes: 480, pickups: null }, { day: TODAY, minutes: 480, pickups: null }];
  assert.notEqual(evalWith(p, gap).action, 'back');
  const p2 = prog({ level: 2, level_since: TODAY });
  const before = [{ day: '2026-12-11', minutes: 480, pickups: null }, { day: TODAY, minutes: 480, pickups: null }];
  assert.notEqual(evalWith(p2, before).action, 'back', 'ngày 11 là của cấp trước');
});

test('cấp 1 không có cấp nào để lùi: giữ cấp và không phạt', () => {
  const d = [...drift('2026-12-05', [250, 250, 250, 250, 250]), { day: '2026-12-11', minutes: 480, pickups: null }, { day: TODAY, minutes: 480, pickups: null }];
  const e = evalWith(prog({ level: 1 }), d);
  assert.notEqual(e.action, 'back');
});

test('trần cấp theo mức hỗ trợ: tới trần thì duy trì, không đẩy lên nữa', () => {
  const mins = [200, 200, 200, 200, 200, 200, 200];
  const at = (tier: DetoxTier, level: DetoxLevel) => evalWith(prog({ tier, level, level_since: '2026-12-01' }), mins);
  assert.equal(at('light', 2).action, 'maintain');
  assert.equal(at('light', 1).action, 'advance');
  assert.equal(at('moderate', 3).action, 'maintain');
  assert.equal(at('moderate', 2).action, 'advance');
  assert.deepEqual([at('heavy', 3).action, at('heavy', 3).nextLevel], ['advance', 4]);
  assert.equal(at('heavy', 4).action, 'maintain');
});

test('người dùng tự chọn cấp vượt trần của mức: engine chỉ duy trì, không đẩy tiếp', () => {
  assert.equal(evalWith(prog({ tier: 'light', level: 3 }), [200, 200, 200, 200, 200, 200, 200]).action, 'maintain');
});

test('lời lẽ không phán xét và không có chữ "nghiện" trong mọi kết quả xét cấp', () => {
  const banned = /\blười\b|thất bại|yếu đuối|xấu hổ|đáng trách|tồi tệ|nghiện/i;
  const cases = [
    evalWith(prog(), [220, 230, 210, 240, 225, 215, 220]),
    evalWith(prog(), [310, 300, 290, 305, 300, 295, 300]),
    evalWith(prog(), [200, 200]),
    evalWith(prog({ level_since: '2026-12-10' }), [100, 100, 100, 100]),
    evalWith(prog({ level: 2, level_since: '2026-12-05' }), [...drift('2026-12-05', [250, 250, 250, 250, 250, 250]), { day: '2026-12-11', minutes: 470, pickups: null }, { day: TODAY, minutes: 470, pickups: null }]),
    evalWith(prog({ tier: 'light', level: 2 }), [200, 200, 200, 200, 200, 200, 200]),
  ];
  for (const e of cases) assert.doesNotMatch(`${e.headline} ${e.detail}`, banned);
});

// ---------------------------------------------------------------- dải 7 ngày, hỗ trợ, tiện ích
test('weekStrip: ngày trước khi vào cấp, ngày đạt, ngày hụt, hôm nay chưa đạt', () => {
  const p = prog({ started_on: '2026-12-08', level_since: '2026-12-08' });
  const days: DetoxDay[] = [
    { day: '2026-12-08', done: ['notif_batch', 'if_then', 'bed_charge'], craving: null },
    { day: '2026-12-09', done: ['bed_charge'], craving: null },
  ];
  const urge = new Set(['2026-12-08', '2026-12-09', '2026-12-10']);
  const strip = weekStrip(p, days, urge, TODAY).map((s) => s.state);
  assert.deepEqual(strip, ['before', 'before', 'done', 'done', 'missed', 'missed', 'today']);
});

test('supportEmphasis: mức nhiều luôn nổi bật; mức khác chỉ khi 3 lần check-in gần nhất đều từ 4 trở lên', () => {
  const day = (d: string, c: number | null): DetoxDay => ({ day: d, done: [], craving: c });
  assert.equal(supportEmphasis({ tier: 'heavy' }, []), true);
  assert.equal(supportEmphasis({ tier: 'light' }, [day('2026-12-10', 4), day('2026-12-11', 5), day('2026-12-12', 4)]), true);
  assert.equal(supportEmphasis({ tier: 'light' }, [day('2026-12-10', 4), day('2026-12-11', 3), day('2026-12-12', 4)]), false);
  assert.equal(supportEmphasis({ tier: 'light' }, [day('2026-12-11', 5), day('2026-12-12', 5)]), false, 'chưa đủ 3 lần');
});

test('startProgram, moveLevel, toLevel', () => {
  const p = startProgram({ tier: 'moderate', today: TODAY, baselineMin: 250 });
  assert.deepEqual(p, { tier: 'moderate', level: 1, level_since: TODAY, started_on: TODAY, baseline_min: 250 });
  const q = moveLevel(p, 3, '2026-12-20');
  assert.deepEqual([q.level, q.level_since, q.started_on], [3, '2026-12-20', TODAY]);
  assert.equal(toLevel(2), 2);
  assert.equal(toLevel(5), null);
  assert.equal(toLevel(0), null);
});
