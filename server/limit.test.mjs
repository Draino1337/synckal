import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { boot } from './fixture.mjs';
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

test('поток с одного адреса обрывается: и сообщения, и подключения', async (t) => {
  const app = await boot(t, { joinLimit: limiter(3, 60_000), messageLimit: limiter(50, 60_000) });
  const host = await app.join(await app.create());
  await host.next('welcome');
  host.ws.on('error', () => {});
  const closed = once(host.ws, 'close', { signal: AbortSignal.timeout(2500) });
  for (let i = 0; i < 60; i++) host.send({ t: 'ping' });
  await closed;
  const opened = await Promise.all(
    Array.from({ length: 5 }, () => {
      const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`);
      return new Promise((done) => ws.on('open', () => done(true)).on('error', () => done(false)));
    }),
  );
  assert.equal(opened.filter(Boolean).length, 2); // третье из трёх потратил ведущий
});
