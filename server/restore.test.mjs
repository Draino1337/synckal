import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { boot } from './fixture.mjs';

test('после потери диска вкладка возвращает снимок без переназначения владельца', async (t) => {
  const opts = { recoveryKey: 'test-key' };
  const a = await boot(t, opts);
  const id = await a.create();
  const host = await a.join(id);
  host.send({ t: 'settings', title: 'Киновечер', open: false });
  host.send({ t: 'add', url: 'https://youtu.be/jNQXAC9IVRw?t=42' });
  host.send({ t: 'add', url: 'aaaaaaaaaaa' });
  const { ticket, room } = await host.next('room', (d) => d.room.queue.length === 1);
  assert.ok(ticket);
  await a.close();

  const b = await boot(t, opts);
  const restore = { was: { role: 'leader', creator: true }, settings: { listed: true } };
  await (await b.join(id, 'guest', { restore })).next('missing');
  await (await b.join('other', 'guest', { ticket })).next('missing');
  await (await b.join(id, 'guest', { ticket: 'bad' + ticket })).next('missing');
  const guest = await b.join(id, 'guest', { ticket, restore });
  const w = await guest.next('welcome');
  assert.equal(w.room.player.videoId, 'jNQXAC9IVRw');
  assert.equal(w.room.player.rev, room.player.rev + 1);
  assert.ok(w.room.player.pos >= 42);
  assert.equal(w.room.player.playing, false);
  assert.deepEqual(w.room.queue, room.queue);
  assert.deepEqual(w.room.settings, room.settings);
  assert.equal(w.room.users[0].role, 'user');
  assert.equal(w.chat.at(-1).text, 'Сервер обновился — комната восстановлена');
  const owner = await b.join(id, 'host', { name: 'Боря' });
  const welcome = await owner.next('welcome');
  assert.equal(welcome.room.users.find((u) => u.creator).role, 'leader');

  owner.ws.close();
  await once(owner.ws, 'close');
  const back = await b.join(id, 'host', { name: 'Боря' });
  const messages = (await back.next('welcome')).chat.filter((m) => m.text.startsWith('Боря')).map((m) => m.text);
  assert.deepEqual(messages, ['Боря заходит в комнату']);
});

test('старая вкладка 1.18.1 подключается к живой комнате и не пересоздаёт истёкшую', async (t) => {
  const a = await boot(t);
  const id = await a.create();
  const old = { protocol: undefined, restore: { was: { creator: true, role: 'leader' } } };
  const legacy = await a.join(id, 'guest', old);
  assert.equal((await legacy.next('welcome')).room.users[0].role, 'user');
  await (await a.join('missing', 'guest', old)).next('disbanded');
});
