import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { outbox, MAX_BUFFER } from './outbox.mjs';
import { writer } from './storage.mjs';

test('медленное соединение получает последний снимок и все события, переполнение отключает только его', async () => {
  const ws = new EventEmitter();
  const log = [];
  Object.assign(ws, { readyState: 1, bufferedAmount: MAX_BUFFER / 2, send: (x) => log.push(x), terminate: () => ws.emit('close') });
  const stats = { maxBuffer: 0, dropped: 0 };
  const send = outbox(ws, stats);
  for (let i = 0; i < 100; i++) send('room' + i, true);
  send('chat');
  ws.bufferedAmount = 0;
  await delay(140);
  assert.deepEqual(log, ['chat', 'room99']);
  ws.bufferedAmount = MAX_BUFFER;
  send('chat');
  assert.equal(stats.dropped, 1);
});

test('последнее изменение сохраняется даже при медленной записи предыдущего', async () => {
  const log = [];
  let state = 1;
  const db = writer(
    {
      async put(id, data) {
        await delay(10);
        log.push(data);
      },
    },
    () => state,
  );
  db.save('abc');
  await Promise.resolve();
  state++;
  db.save('abc');
  state++;
  await db.save('abc');
  assert.deepEqual(log, [1, 3]);
});
