import { test } from 'node:test';
import assert from 'node:assert/strict';

// Đổi múi giờ sang nơi có giờ mùa hè TRƯỚC khi dùng Date, để kiểm tra ngày 23 giờ và 25 giờ.
process.env.TZ = 'America/New_York';
const { addDays, daysBetween, weekStartISO, toISODate } = await import('./dates.ts');

test('ngày có giờ mùa hè (23 hoặc 25 giờ) vẫn cộng đúng từng ngày', () => {
  assert.equal(addDays('2026-03-07', 1), '2026-03-08'); // ngày bắt đầu giờ mùa hè ở Mỹ
  assert.equal(addDays('2026-03-07', 2), '2026-03-09');
  assert.equal(addDays('2026-10-31', 2), '2026-11-02'); // ngày kết thúc giờ mùa hè
  assert.equal(daysBetween('2026-03-07', '2026-03-10'), 3);
  assert.equal(daysBetween('2026-10-30', '2026-11-03'), 4);
  assert.equal(weekStartISO(new Date(2026, 2, 8, 12)), '2026-03-02');
  assert.equal(toISODate(new Date(2026, 10, 1, 23, 30)), '2026-11-01');
});
