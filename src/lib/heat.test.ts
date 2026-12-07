import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVE_MIN, buildHeat, heatLevel } from './heat.ts';

const WS = '2026-11-30'; // thứ Hai
const at = (month: number, day: number, h: number, m = 0) => new Date(2026, month - 1, day, h, m).toISOString();
const entry = (start: string, end: string, duration_seconds: number, away_seconds = 0) => ({ started_at: start, ended_at: end, duration_seconds, away_seconds });
const cell = (heat: ReturnType<typeof buildHeat>, dayIdx: number, hour: number) => heat.cells[dayIdx][heat.hours.indexOf(hour)];

test('heat: một phiên trong một giờ được tính đúng số phút', () => {
  const h = buildHeat([entry(at(11, 30, 19, 10), at(11, 30, 19, 50), 2400)], WS);
  assert.equal(cell(h, 0, 19), 40);
  assert.equal(h.total, 40);
  assert.equal(h.dayTotals[0], 40);
  assert.equal(h.activeDays, 1);
});

test('heat: phiên chạy qua nhiều giờ được chia theo thời gian thật', () => {
  const h = buildHeat([entry(at(11, 30, 18, 30), at(11, 30, 19, 30), 3600)], WS);
  assert.equal(cell(h, 0, 18), 30);
  assert.equal(cell(h, 0, 19), 30);
});

test('heat: phiên qua nửa đêm được chia sang ngày hôm sau và bảng mở rộng tới giờ đó', () => {
  const h = buildHeat([entry(at(11, 30, 23, 30), at(12, 1, 0, 30), 3600)], WS);
  assert.equal(cell(h, 0, 23), 30);
  assert.equal(cell(h, 1, 0), 30);
  assert.equal(h.hours[0], 0);
});

test('heat: thời gian rời tab được trừ đi, ô nhạt hơn tương ứng', () => {
  const h = buildHeat([entry(at(12, 1, 19, 0), at(12, 1, 20, 0), 3600, 1200)], WS);
  assert.equal(cell(h, 1, 19), 40);
});

test('heat: phiên ngoài tuần đang xem và dữ liệu hỏng bị bỏ qua', () => {
  const h = buildHeat(
    [
      entry(at(12, 7, 19, 0), at(12, 7, 20, 0), 3600), // thứ Hai tuần sau
      entry(at(11, 29, 19, 0), at(11, 29, 20, 0), 3600), // Chủ nhật tuần trước
      entry('hỏng', at(12, 1, 20, 0), 3600),
      entry(at(12, 1, 20, 0), at(12, 1, 19, 0), 3600), // kết thúc trước khi bắt đầu
      entry(at(12, 1, 19, 0), at(12, 1, 20, 0), 100, 500), // rời tab nhiều hơn thời lượng
    ],
    WS,
  );
  assert.equal(h.total, 0);
  assert.equal(h.activeDays, 0);
  assert.equal(h.bestWindow, null);
});

test('heat: số ngày có học và hai giờ học nhiều nhất', () => {
  const h = buildHeat(
    [entry(at(11, 30, 19, 0), at(11, 30, 21, 0), 7200), entry(at(12, 2, 19, 30), at(12, 2, 20, 30), 3600), entry(at(12, 3, 7, 0), at(12, 3, 7, ACTIVE_MIN - 1), (ACTIVE_MIN - 1) * 60)],
    WS,
  );
  assert.equal(h.activeDays, 2, 'ngày chỉ có dưới 10 phút không tính là có học');
  assert.deepEqual(h.bestWindow, { from: 19, to: 21, minutes: 180 });
});

test('heat: mức màu theo ngưỡng', () => {
  const lv = [0, 0.5, 1, 9, 10, 24, 25, 44, 45, 60].map(heatLevel);
  assert.deepEqual(lv, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('heat: ô không bao giờ vượt 60 phút và kết quả ổn định', () => {
  const es = [entry(at(12, 1, 19, 0), at(12, 1, 19, 40), 2400), entry(at(12, 1, 19, 20), at(12, 1, 20, 0), 2400)];
  const a = buildHeat(es, WS);
  assert.ok(a.cells.every((row) => row.every((m) => m >= 0 && m <= 60)));
  assert.equal(cell(a, 1, 19), 60, 'hai phiên chồng nhau bị chặn ở 60 phút');
  assert.deepEqual(a, buildHeat(es, WS));
});
