import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PREFS, normalizePrefs } from '../lib/prefs.ts';
import { BANNED_WORDS } from './copy.ts';
import { STREAK_COPY } from './scrollcopy.ts';
import { formatStreak, nextMilestone, resetStreak, startStreak, streakView } from './streak.ts';

const T0 = Date.parse('2026-11-20T08:00:00.000Z');
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const prefs = (over = {}) => ({ ...DEFAULT_PREFS, streak_on: true, streak_since: null, streak_best_sec: 0, streak_total_sec: 0, ...over });

test('streakView: tắt, chưa bắt đầu, đang chạy', () => {
  assert.equal(streakView(prefs({ streak_on: false }), T0).state, 'off');
  assert.equal(streakView(prefs(), T0).state, 'idle');
  const v = streakView(prefs({ streak_since: new Date(T0 - 3 * DAY - 4 * HOUR).toISOString() }), T0);
  assert.equal(v.state, 'running');
  assert.equal(v.seconds, 3 * 86400 + 4 * 3600);
  assert.equal(v.best, v.seconds, 'chuỗi đang chạy dài hơn kỷ lục cũ thì tự thành kỷ lục');
  assert.equal(v.total, v.seconds);
});

test('streakView: kỷ lục và tổng cộng dồn chuỗi đang chạy; không bao giờ âm; chịu được dữ liệu hỏng', () => {
  const v = streakView(prefs({ streak_since: new Date(T0 - HOUR).toISOString(), streak_best_sec: 7 * 86400, streak_total_sec: 20 * 86400 }), T0);
  assert.equal(v.best, 7 * 86400, 'kỷ lục cũ dài hơn thì giữ');
  assert.equal(v.total, 20 * 86400 + 3600);
  const future = streakView(prefs({ streak_since: new Date(T0 + 5 * DAY).toISOString() }), T0);
  assert.equal(future.seconds, 0, 'đồng hồ lệch về tương lai');
  assert.equal(streakView(prefs({ streak_since: 'không phải ngày' }), T0).state, 'idle');
  assert.equal(streakView(prefs({ streak_since: new Date(T0 - HOUR).toISOString() }), Number.NaN).seconds, 0);
  assert.equal(streakView(prefs({ streak_best_sec: -5, streak_total_sec: Number.NaN }), T0).best, 0);
});

test('resetStreak: về 0, bắt đầu lại ngay, giữ kỷ lục và tổng thời gian', () => {
  const p = prefs({ streak_since: new Date(T0 - 3 * DAY).toISOString(), streak_best_sec: 2 * 86400, streak_total_sec: 10 * 86400 });
  const patch = resetStreak(p, T0);
  assert.equal(patch.streak_since, new Date(T0).toISOString());
  assert.equal(patch.streak_best_sec, 3 * 86400, 'chuỗi vừa kết thúc vượt kỷ lục cũ');
  assert.equal(patch.streak_total_sec, 13 * 86400);
  const after = streakView({ ...p, ...patch }, T0);
  assert.equal(after.seconds, 0);
  assert.equal(after.best, 3 * 86400);
  assert.equal(after.total, 13 * 86400);
  // Đặt lại hai lần liên tiếp không làm tổng thời gian tăng thêm.
  const again = resetStreak({ ...p, ...patch }, T0 + 1000);
  assert.ok(again.streak_total_sec - patch.streak_total_sec <= 1);
  // Chuỗi ngắn hơn kỷ lục thì kỷ lục không đổi.
  const short = resetStreak(prefs({ streak_since: new Date(T0 - HOUR).toISOString(), streak_best_sec: 5 * 86400 }), T0);
  assert.equal(short.streak_best_sec, 5 * 86400);
  // Đặt lại khi chưa bắt đầu chính là bắt đầu.
  const idle = resetStreak(prefs(), T0);
  assert.equal(idle.streak_since, new Date(T0).toISOString());
  assert.equal(idle.streak_total_sec, 0);
  assert.equal(startStreak(T0).streak_since, new Date(T0).toISOString());
});

test('formatStreak và nextMilestone', () => {
  assert.equal(formatStreak(0), 'Chưa đầy 1 phút');
  assert.equal(formatStreak(59), 'Chưa đầy 1 phút');
  assert.equal(formatStreak(60 * 12), '12 phút');
  assert.equal(formatStreak(3600), '1 giờ');
  assert.equal(formatStreak(5 * 3600 + 20 * 60), '5 giờ 20 phút');
  assert.equal(formatStreak(86400), '1 ngày');
  assert.equal(formatStreak(3 * 86400 + 4 * 3600), '3 ngày 4 giờ');
  assert.equal(formatStreak(Number.NaN), 'Chưa đầy 1 phút');
  assert.equal(formatStreak(-10), 'Chưa đầy 1 phút');
  assert.deepEqual(nextMilestone(0), { label: '1 giờ', remaining: 3600 });
  assert.equal(nextMilestone(3600)?.label, '6 giờ');
  assert.equal(nextMilestone(86400 - 60)?.remaining, 60);
  assert.equal(nextMilestone(400 * 86400), null);
});

test('normalizePrefs: trường chuỗi không lướt bị ép về giá trị hợp lệ', () => {
  const d = normalizePrefs({});
  assert.equal(d.streak_on, true);
  assert.equal(d.streak_since, null);
  const p = normalizePrefs({ streak_on: 'sai', streak_since: 'hôm qua', streak_best_sec: -3, streak_total_sec: 9e15 });
  assert.equal(p.streak_on, true);
  assert.equal(p.streak_since, null);
  assert.equal(p.streak_best_sec, 0);
  assert.equal(p.streak_total_sec, 1_000_000_000);
  const ok = normalizePrefs({ streak_since: '2026-11-20T08:00:00Z', streak_on: false });
  assert.equal(ok.streak_since, '2026-11-20T08:00:00.000Z');
  assert.equal(ok.streak_on, false);
});

test('câu chữ chuỗi không lướt: trung tính, không có từ gây áy náy', () => {
  const texts = [
    STREAK_COPY.title, STREAK_COPY.rule, STREAK_COPY.idle, STREAK_COPY.honest, STREAK_COPY.slipTitle, STREAK_COPY.slipAsk,
    STREAK_COPY.slipBody('3 ngày 4 giờ', '7 ngày'), STREAK_COPY.after('20 ngày'), STREAK_COPY.gate('2 giờ'), STREAK_COPY.gateAdmit,
    STREAK_COPY.milestone('1 ngày', '5 giờ'),
  ];
  for (const t of texts) {
    assert.ok(t.trim().length > 0);
    for (const w of BANNED_WORDS) assert.ok(!t.toLowerCase().includes(w), `"${w}" trong: ${t}`);
  }
});
