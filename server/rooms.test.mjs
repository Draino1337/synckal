import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileStore } from './storage.mjs';
import { boot } from './fixture.mjs';

test('после перезапуска гость не становится владельцем, настройки, очередь и роспуск сохраняются', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'synckal-test-'));
  const store = await fileStore(dir);
  const a = await boot(t, { store });
  const id = await a.create();
  const host = await a.join(id);
  await host.next('welcome');
  host.send({ t: 'settings', open: false, title: 'Секрет' });
  host.send({ t: 'add', url: 'https://youtu.be/aaaaaaaaaaa?t=42' });
  host.send({ t: 'add', url: 'bbbbbbbbbbb' });
  await host.state((r) => r.queue.length === 1);
  const preview = await (await fetch(a.base + '/r/' + id)).text();
  assert.doesNotMatch(preview, /Секрет|aaaaaaaaaaa/);
  await a.close();

  const b = await boot(t, { store });
  const guest = await b.join(id, 'guest');
  const { room } = await guest.next('welcome');
  assert.equal(room.users[0].role, 'user');
  assert.ok(!room.users[0].creator);
  assert.equal(room.settings.open, false);
  assert.equal(room.settings.title, 'Секрет');
  assert.equal(room.player.playing, false);
  assert.equal(room.queue[0].videoId, 'bbbbbbbbbbb');
  assert.ok(room.player.pos >= 42);
  assert.deepEqual((await (await fetch(b.base + '/api/rooms')).json()).rooms, []);
  guest.send({ t: 'disband' });
  await guest.next('error');
  const owner = await b.join(id);
  assert.equal((await owner.next('welcome')).room.users.find((u) => u.creator).role, 'leader');
  owner.send({ t: 'disband' });
  await guest.next('disbanded');
  await b.close();
  const c = await boot(t, { store });
  await (await c.join(id)).next('disbanded');
  await c.close();
  await rm(dir, { recursive: true });
});

test('неизвестный и просроченный коды не создают комнату', async (t) => {
  let now = 100;
  const app = await boot(t, { clock: () => now });
  await (await app.join('missing')).next('missing');
  const id = await app.create(true);
  now += 600001;
  await (await app.join(id)).next('missing');
  assert.equal((await fetch(app.base + '/api/health')).status, 200);
});

test('перемотка, пауза и повторный пропуск первого элемента не влияют на вторую копию видео', async (t) => {
  const app = await boot(t);
  const host = await app.join(await app.create());
  host.send({ t: 'add', url: 'aaaaaaaaaaa' });
  host.send({ t: 'add', url: 'aaaaaaaaaaa' });
  const { player } = await host.state((r) => r.queue.length === 1);
  const item = player.item;
  host.send({ t: 'skip', item });
  const second = await host.state((r) => r.player.item !== item);
  for (const t of ['seek', 'pause', 'skip']) host.send({ t, item, pos: 123 });
  host.send({ t: 'settings', title: 'ok' });
  const state = await host.state((r) => r.settings.title === 'ok');
  assert.deepEqual(state.player, second.player);
});

test('ответы в обратном порядке, недоступный ролик и повтор после потери подтверждения', async (t) => {
  const { promise, resolve } = Promise.withResolvers();
  const app = await boot(t, {
    metadata: async (id) => {
      if (id.startsWith('a')) await promise;
      if (id.startsWith('b')) return null;
      if (id.startsWith('c')) resolve();
      return { title: id, author: '' };
    },
  });
  const host = await app.join(await app.create());
  for (const rid of ['a', 'b', 'c', 'c']) host.send({ t: 'add', url: rid.repeat(11), rid });
  const state = await host.state((r) => r.queue.length === 1);
  assert.equal(state.player.videoId, 'aaaaaaaaaaa');
  assert.equal(state.queue[0].videoId, 'ccccccccccc');
  host.send({ t: 'chat', text: 'один', rid: 'message' });
  await host.next('ack', (d) => d.rid === 'message');
  host.send({ t: 'chat', text: 'один', rid: 'message' });
  host.send({ t: 'add', url: 'ccccccccccc', rid: 'c' });
  await host.next('ack', (d) => d.rid === 'c');
  const guest = await app.join(state.id, 'other');
  const welcome = await guest.next('welcome');
  assert.equal(welcome.room.queue.length, 1);
  assert.equal(welcome.chat.filter((m) => m.text === 'один').length, 1);
});

test('при смене прав завершившийся ролик переключается только один раз', async (t) => {
  const app = await boot(t);
  const id = await app.create();
  const host = await app.join(id);
  host.send({ t: 'settings', open: false });
  for (const x of 'abc') host.send({ t: 'add', url: x.repeat(11) });
  const { player } = await host.state((r) => r.queue.length === 2);
  const guest = await app.join(id, 'guest');
  const { you } = await guest.next('welcome');
  const end = { t: 'ended', rev: player.rev, item: player.item };
  guest.send(end);
  guest.send({ t: 'ping' });
  await guest.next('pong');
  host.send({ t: 'promote', uid: you, role: 'leader' });
  const promoted = await guest.state((r) => r.users.some((u) => u.id === you && u.role === 'leader'));
  assert.equal(promoted.player.item, player.item);
  guest.send(end);
  guest.send(end);
  guest.send({ t: 'settings', title: 'done' });
  const state = await guest.state((r) => r.settings.title === 'done');
  assert.equal(state.player.videoId, 'bbbbbbbbbbb');
  assert.equal(state.queue.length, 1);
});

test('полная очередь из 300 видео, пауза и перемотка при медленном соединении', async (t) => {
  const queue = Array.from({ length: 300 }, (_, i) => ({ id: String(i), videoId: 'aaaaaaaaaaa', title: 'тест'.repeat(50), by: 'Гость' }));
  const state = {
    id: 'full',
    created: Date.now(),
    emptySince: Date.now(),
    creatorCid: 'host',
    leaderCid: 'host',
    settings: { open: true, listed: false, title: '' },
    queue,
    player: { item: 'now', videoId: 'bbbbbbbbbbb', playing: false, pos: 0, rate: 1, at: Date.now(), rev: 1 },
  };
  const app = await boot(t, { store: { load: async () => [state], put() {} } });
  const host = await app.join('full');
  const slow = await app.join('full', 'slow');
  const guest = await app.join('full', 'guest');
  await slow.next('welcome');
  slow.ws.pause();
  assert.equal((await guest.next('welcome')).room.queue.length, 300);
  host.send({ t: 'add', url: 'ccccccccccc', rid: 'full' });
  assert.match((await host.next('ack')).error, /переполнена/);
  for (let i = 1; i <= 40; i++) {
    host.send({ t: 'seek', item: 'now', pos: i });
    await guest.state((r) => r.player.pos === i);
  }
  host.send({ t: 'play', item: 'now', pos: 41 });
  await guest.state((r) => r.player.playing);
  host.send({ t: 'pause', item: 'now', pos: 42 });
  await guest.state((r) => !r.player.playing && r.player.pos === 42);
  slow.ws.resume();
  await slow.state((r) => r.player.pos === 42);
});

test('онлайн объединяет вкладки, включает гостей главной и не раскрывает закрытые комнаты', async (t) => {
  let now = 1000;
  const app = await boot(t, { clock: () => now });
  const stats = async (cid) => (await fetch(app.base + '/api/presence', { headers: { 'x-client-id': cid } })).json();
  assert.deepEqual(await stats('host'), { online: 1, active: 0 });
  const id = await app.create(false);
  await (await app.join(id)).next('welcome');
  await (await app.join(id)).next('welcome');
  await (await app.join(id, 'guest')).next('welcome');
  const lobby = await fetch(app.base + '/api/rooms', { headers: { 'x-client-id': 'viewer' } });
  assert.deepEqual(await lobby.json(), { online: 3, active: 1, rooms: [] });
  now += 16000;
  assert.deepEqual(await stats('guest'), { online: 2, active: 1 });
});
