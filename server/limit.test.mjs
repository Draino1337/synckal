import test from 'node:test';
import assert from 'node:assert/strict';
import { limiter } from './limit.mjs';

test('запас сразу, дальше по одному, у каждого ключа свой', () => {
  const take = limiter(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => take('a', 0)), [true, true, true, false]);
  assert.equal(take('b', 0), true);
  assert.equal(take('a', 999), false);
  assert.equal(take('a', 1000), true);
  assert.equal(take('a', 1000), false);
  take.sweep(10_000);
  assert.deepEqual([1, 2, 3, 4].map(() => take('a', 10_000)), [true, true, true, false]);
});
