import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Countdown } from '../types.ts';
import {
  calendarDaysLeft, dueFromParts, elapsedFraction, formatRemaining, headline, partsFromDue, remaining, sortCountdowns, studiedSeconds,
} from './countdown.ts';

const iso = (ms: number) => new Date(ms).toISOString();

test('remaining: tách ngày, giờ, phút, giây', () => {
  const now = Date.UTC(2026, 10, 29, 8, 0, 0);
  const due = iso(Date.UTC(2026, 11, 2, 12, 5, 6)); // sau 3 ngày 4 giờ 5 phút 6 giây
  const r = remaining(due, now);
  assert.equal(r.reached, false);
  assert.deepEqual([r.days, r.hours, r.minutes, r.seconds], [3, 4, 5, 6]);
});

test('remaining: đúng mốc và đã qua mốc đều tính là đã tới hạn', () => {
  const due = iso(Date.UTC(2026, 11, 1, 0, 0, 0));
  assert.equal(remaining(due, Date.UTC(2026, 11, 1, 0, 0, 0)).reached, true);
  const r = remaining(due, Date.UTC(2026, 11, 1, 0, 1, 30));
  assert.equal(r.reached, true);
  assert.deepEqual([r.days, r.hours, r.minutes, r.seconds], [0, 0, 1, 30]);
});

test('remaining: dữ liệu hỏng không ném lỗi', () => {
  assert.doesNotThrow(() => remaining('hỏng', Date.now()));
  assert.equal(remaining('hỏng', 5).reached, true);
});

test('calendarDaysLeft: tính theo ngày lịch, qua ranh giới tháng', () => {
  const now = new Date(2026, 10, 29, 22, 0); // 29/11/2026 22:00 giờ local
  assert.equal(calendarDaysLeft(new Date(2026, 11, 1, 7, 30).toISOString(), now), 2);
  assert.equal(calendarDaysLeft(new Date(2026, 10, 29, 23, 59).toISOString(), now), 0);
  assert.equal(calendarDaysLeft(new Date(2026, 10, 28, 9, 0).toISOString(), now), -1);
  assert.equal(calendarDaysLeft('hỏng', now), 0);
});

test('elapsedFraction: luôn nằm trong 0..1', () => {
  const c = Date.UTC(2026, 0, 1);
  const d = Date.UTC(2026, 0, 11);
  assert.equal(elapsedFraction(iso(c), iso(d), c - 1000), 0);
  assert.equal(elapsedFraction(iso(c), iso(d), c + 5 * 86_400_000), 0.5);
  assert.equal(elapsedFraction(iso(c), iso(d), d + 1000), 1);
  assert.equal(elapsedFraction(iso(d), iso(c), d), 1); // hạn đặt trước lúc tạo
  assert.equal(elapsedFraction('hỏng', iso(d), d), 0);
});

test('formatRemaining: chọn hai đơn vị lớn nhất, giây chỉ hiện khi được yêu cầu', () => {
  const mk = (days: number, hours: number, minutes: number, seconds = 0) => ({ reached: false, totalMs: 1, days, hours, minutes, seconds });
  assert.equal(formatRemaining(mk(23, 4, 9)), '23 ngày 4 giờ');
  assert.equal(formatRemaining(mk(2, 0, 30)), '2 ngày');
  assert.equal(formatRemaining(mk(0, 5, 12)), '5 giờ 12 phút');
  assert.equal(formatRemaining(mk(0, 5, 0)), '5 giờ');
  assert.equal(formatRemaining(mk(0, 0, 12, 7)), '12 phút');
  assert.equal(formatRemaining(mk(0, 0, 12, 7), true), '12 phút 7 giây');
  assert.equal(formatRemaining(mk(0, 0, 0, 30)), 'dưới 1 phút');
  assert.equal(formatRemaining(mk(0, 0, 0, 30), true), '30 giây');
});

test('headline: chữ lớn theo ngày lịch', () => {
  assert.deepEqual(headline(23, false), { big: '23', unit: 'ngày nữa', near: false });
  assert.deepEqual(headline(3, false), { big: '3', unit: 'ngày nữa', near: true });
  assert.deepEqual(headline(4, false), { big: '4', unit: 'ngày nữa', near: false });
  assert.deepEqual(headline(0, false), { big: 'Hôm nay', unit: '', near: true });
  assert.deepEqual(headline(0, true), { big: 'Đã đến hạn', unit: '', near: false });
  assert.deepEqual(headline(-4, true), { big: 'Đã qua 4 ngày', unit: '', near: false });
});

test('dueFromParts và partsFromDue khép kín, từ chối giá trị không hợp lệ', () => {
  const due = dueFromParts('2027-01-15', '07:30');
  assert.ok(due);
  assert.deepEqual(partsFromDue(due), { date: '2027-01-15', time: '07:30' });
  assert.equal(dueFromParts('2027-02-30', '07:30'), null);
  assert.equal(dueFromParts('', '07:30'), null);
  assert.equal(dueFromParts('2027-01-15', ''), null);
  assert.equal(dueFromParts('2027-01-15', '25:00'), null);
  assert.equal(dueFromParts('0001-01-15', '07:30'), null);
});

test('sortCountdowns: chưa xong theo hạn gần nhất, đã xong xuống cuối', () => {
  const mk = (id: string, due: string, done: boolean): Countdown => ({
    id, title: id, due_at: due, area_id: null, note: null, done, created_at: '2026-01-01T00:00:00Z',
  });
  const out = sortCountdowns([
    mk('xa', '2027-03-01T00:00:00Z', false),
    mk('xong-cu', '2026-02-01T00:00:00Z', true),
    mk('gan', '2027-01-01T00:00:00Z', false),
    mk('xong-moi', '2026-06-01T00:00:00Z', true),
  ]);
  assert.deepEqual(out.map((c) => c.id), ['gan', 'xa', 'xong-moi', 'xong-cu']);
});

test('studiedSeconds: chỉ cộng đúng lĩnh vực và các phiên từ mốc thời gian trở đi', () => {
  const since = Date.UTC(2026, 10, 1);
  const e = (area_id: string, at: number, duration_seconds: number) => ({ area_id, started_at: iso(at), duration_seconds });
  const entries = [
    e('toan', since + 1000, 600),
    e('toan', since + 86_400_000, 900),
    e('toan', since - 1000, 5000), // trước mốc: không tính
    e('ly', since + 1000, 700), // lĩnh vực khác: không tính
  ];
  assert.equal(studiedSeconds(entries, 'toan', since), 1500);
  assert.equal(studiedSeconds(entries, 'hoa', since), 0);
  assert.equal(studiedSeconds([], 'toan', since), 0);
});
