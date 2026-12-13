import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stableHash } from './signature.ts';

test('stableHash: cùng nội dung ra cùng kết quả, không phụ thuộc thứ tự khóa', () => {
  assert.equal(stableHash({ a: 1, b: [1, 2, { x: 'y', z: null }] }), stableHash({ b: [1, 2, { z: null, x: 'y' }], a: 1 }));
});

test('stableHash: khác nội dung ra khác kết quả', () => {
  const seen = new Set([
    stableHash({ a: 1 }), stableHash({ a: 2 }), stableHash({ b: 1 }), stableHash([1, 2]), stableHash([2, 1]), stableHash('1'), stableHash(1),
    stableHash(null), stableHash({ a: [1] }), stableHash({ a: [] }),
  ]);
  assert.equal(seen.size, 10);
});
