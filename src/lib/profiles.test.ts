import assert from 'node:assert/strict';
import test from 'node:test';
import type { AreaColor, FixedBlock } from '../types.ts';
import { DEFAULT_PREFS } from './prefs.ts';
import { DEFAULT_SHIFTS, PROFILES, allAreaSuggestions, profileById, schoolRows, urgePlanFor, workRows } from './profiles.ts';
import { parseHHMM } from '../engine/time.ts';
import { freeWindows } from '../engine/windows.ts';
import { buildToday } from '../engine/today.ts';

const COLORS: AreaColor[] = ['blue', 'sky', 'teal', 'green', 'amber', 'orange', 'rose', 'slate'];

test('hồ sơ người dùng: dữ liệu hợp lệ, không trùng, mỗi người một khác', () => {
  assert.equal(new Set(PROFILES.map((p) => p.id)).size, PROFILES.length);
  assert.ok(PROFILES.length >= 4, 'có nhiều hơn một kiểu người dùng');
  for (const p of PROFILES) {
    const names = p.areas.map((a) => a.name.toLowerCase());
    assert.equal(new Set(names).size, names.length, `trùng tên lĩnh vực trong hồ sơ ${p.id}`);
    for (const a of p.areas) {
      assert.ok(a.name.length >= 1 && a.name.length <= 60);
      assert.ok(COLORS.includes(a.color), `màu lạ: ${a.color}`);
      assert.ok(a.weight >= 1 && a.weight <= 3);
      assert.ok(a.kind === 'target' || a.kind === 'limit');
    }
    const w = parseHHMM(p.wake);
    const l = parseHHMM(p.latest);
    assert.ok(w !== null && l !== null && l - w >= 240, `giờ trong ngày của ${p.id} phải cách nhau ít nhất 4 tiếng`);
    assert.ok(p.transition >= 0 && p.transition <= 120);
    assert.ok(['shifts', 'work', 'none'].includes(p.fixed));
    assert.ok(p.label.length > 0 && p.hint.length > 0);
  }
  assert.equal(profileById('custom').areas.length, 0, 'tự thiết lập bắt đầu từ danh sách trống');
  assert.equal(profileById('work').fixed, 'work');
  assert.equal(profileById('school').fixed, 'shifts');
  assert.equal(profileById('khong-co' as never).id, 'custom', 'id lạ rơi về tự thiết lập');
});

test('allAreaSuggestions: gộp mọi hồ sơ, không trùng tên', () => {
  const all = allAreaSuggestions();
  const names = all.map((a) => a.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  assert.ok(all.length >= 8);
  assert.ok(all.some((a) => a.name === 'Dự án cá nhân'));
});

test('schoolRows: mặc định học sáng thứ Hai đến thứ Sáu; chọn cả hai buổi ra hai dòng; giờ sai bị bỏ qua', () => {
  const m = { start: '07:00', end: '11:30' };
  const a = { start: '12:30', end: '17:15' };
  const rows = schoolRows(DEFAULT_SHIFTS, m, a);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((r) => r.weekday), [1, 2, 3, 4, 5]);
  assert.ok(rows.every((r) => r.kind === 'school' && r.start_min === 420 && r.end_min === 690 && r.on_date === null));
  const both = schoolRows(['both', 'none', 'afternoon', 'none', 'none', 'none', 'none'], m, a);
  assert.equal(both.length, 3);
  assert.equal(schoolRows(['morning'], { start: '12:00', end: '11:00' }, a).length, 0, 'kết thúc trước bắt đầu');
  assert.equal(schoolRows(['morning'], { start: 'sai', end: '11:00' }, a).length, 0);
  assert.equal(schoolRows(Array(20).fill('morning') as never, m, a).length, 7, 'chỉ tối đa 7 ngày');
});

test('workRows: giờ làm cho các ngày chọn; giờ sai thì không tạo gì', () => {
  const rows = workRows([true, true, true, true, true, false, false], { start: '08:30', end: '17:30' });
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => r.kind === 'work' && r.start_min === 510 && r.end_min === 1050 && r.title === 'Đi làm'));
  assert.equal(workRows([true], { start: '17:30', end: '08:30' }).length, 0);
  assert.equal(workRows([false, false], { start: '08:30', end: '17:30' }).length, 0);
  assert.equal(workRows(Array(20).fill(true) as never, { start: '08:30', end: '17:30' }).length, 7);
});

test('urgePlanFor: rỗng khi chưa chọn; nêu tối đa hai thứ; bỏ "khác"; không dài quá 160 ký tự', () => {
  assert.equal(urgePlanFor([]), '');
  assert.equal(urgePlanFor(['other']), '');
  assert.match(urgePlanFor(['video']), /video ngắn/);
  const two = urgePlanFor(['video', 'feed', 'game', 'chat']);
  assert.match(two, /video ngắn hoặc mạng xã hội/);
  assert.ok(!/game/.test(two));
  assert.ok(two.length <= 160);
});

const workBlocks = (kind: FixedBlock['kind']): FixedBlock[] =>
  [1, 2, 3, 4, 5].map((wd) => ({ id: `w${wd}`, title: 'Đi làm', kind, weekday: wd, on_date: null, start_min: 510, end_min: 1050 }));

test("loại lịch 'work': chừa thời gian chuẩn bị và đi lại như đi học, khác với bữa ăn", () => {
  const prefs = { ...DEFAULT_PREFS, wake_min: 390, sleep_min: 1320, transition_min: 45 };
  const day = '2026-11-23'; // thứ Hai
  const work = freeWindows(workBlocks('work'), day, prefs);
  assert.deepEqual(work, freeWindows(workBlocks('school'), day, prefs));
  assert.notDeepEqual(work, freeWindows(workBlocks('meal'), day, prefs));
  assert.ok(work.every((w) => !(w.start < 510 && w.end > 465)), 'không xếp học đè lên thời gian chuẩn bị');
});

test("buildToday: mốc chuẩn bị tính cả với giờ làm (loại 'work')", () => {
  const prefs = { ...DEFAULT_PREFS };
  const v = buildToday({ now: new Date(2026, 10, 23, 7, 0), today: '2026-11-23', tasks: [], plan: [], fixed: workBlocks('work'), dayStates: [], entries: [], restDays: new Set(), prefs });
  assert.equal(v.deadline?.atMin, 510 - prefs.transition_min);
  assert.equal(v.deadline?.minutesLeft, 510 - prefs.transition_min - 420);
  const meal = buildToday({ now: new Date(2026, 10, 23, 7, 0), today: '2026-11-23', tasks: [], plan: [], fixed: workBlocks('meal'), dayStates: [], entries: [], restDays: new Set(), prefs });
  assert.equal(meal.deadline, null, 'bữa ăn không có mốc chuẩn bị');
});
