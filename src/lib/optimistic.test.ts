import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newId, removeId, upsertFirst, upsertLast } from './optimistic.ts';

const A = { id: 'a', v: 1 };
const B = { id: 'b', v: 2 };

test('upsertFirst: thay tại chỗ nếu đã có, chưa có thì thêm lên đầu', () => {
  assert.deepEqual(upsertFirst([A, B], { id: 'b', v: 9 }), [A, { id: 'b', v: 9 }]);
  assert.deepEqual(upsertFirst([A], B), [B, A]);
});

test('upsertLast: chưa có thì thêm xuống cuối; hàng tạm bị tải lại xóa mất vẫn được thêm lại khi máy chủ trả về', () => {
  assert.deepEqual(upsertLast([A], B), [A, B]);
  const afterReloadWipedTemp = [A];
  assert.deepEqual(upsertLast(afterReloadWipedTemp, { id: 'tmp', v: 3 }).map((x) => x.id), ['a', 'tmp']);
});

test('removeId: bỏ đúng hàng, không đổi danh sách gốc', () => {
  const src = [A, B];
  assert.deepEqual(removeId(src, 'a'), [B]);
  assert.equal(src.length, 2);
});

test('newId: đúng dạng UUID v4 và không trùng', () => {
  const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const id = newId();
    assert.match(id, re);
    seen.add(id);
  }
  assert.equal(seen.size, 200);
});
