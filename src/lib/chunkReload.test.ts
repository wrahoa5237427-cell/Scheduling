import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChunkError, shouldReload } from './chunkReload.ts';

test('nhận ra lỗi tải file cũ sau deploy, đúng như lỗi web đã báo về', () => {
  assert.equal(isChunkError(new TypeError('Failed to fetch dynamically imported module: https://x.vercel.app/assets/CountdownPage-Bv38ET-u.js')), true);
  assert.equal(isChunkError(new Error('error loading dynamically imported module')), true);
  assert.equal(isChunkError(new Error('Importing a module script failed.')), true);
  assert.equal(isChunkError(new Error('Cannot read properties of undefined')), false);
  assert.equal(isChunkError('network down'), false);
});

test('chỉ tải lại một lần: lần thứ hai trong 15 giây thì thôi, hết 15 giây thì được lại', () => {
  assert.equal(shouldReload(0, 1_700_000_000_000), true, 'chưa từng tải lại');
  assert.equal(shouldReload(1000, 5000), false);
  assert.equal(shouldReload(1000, 16_001), true);
  assert.equal(shouldReload(Number.NaN, 5000), true);
});
