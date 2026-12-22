import test from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './fixture.mjs';

const PICTURE = `px:${'f0a'.repeat(16)}:${'A'.repeat(683)}=`;

test('профиль приходит при входе, меняется у всех вкладок и не принимает чужие значения', async (t) => {
  const app = await boot(t);
  const id = await app.create(true);
  const host = await app.join(id, 'host', { name: 'Аня', avatar: 'glare', color: '#f27aa6', status: 'за чаем' });
  const second = await app.join(id, 'host', { name: 'Аня', avatar: 'glare', color: '#f27aa6' });
  const guest = await app.join(id, 'guest', { avatar: '<img>', color: 'red', status: { toString: 1 } });
  const { room, you } = await guest.next('welcome');
  const [ann, bad] = room.users;
  assert.deepEqual([ann.avatar, ann.status, ann.added], ['glare', 'за чаем', 0]);
  assert.notEqual(ann.color, bad.color);
  assert.ok(ann.since > 0);
  assert.deepEqual([bad.avatar, bad.status], [undefined, undefined]);
  assert.match(bad.color, /^#[0-9a-f]{6}$/);

  host.send({ t: 'profile', name: 'Анна', avatar: 'constructor', color: '#5ee0b8', status: '' });
  const next = await guest.state((r) => r.users[0].name === 'Анна');
  assert.deepEqual([next.users[0].avatar, next.users[0].color, next.users[0].status], ['glare', ann.color, undefined]);
  assert.equal((await second.state((r) => r.users[0].name === 'Анна')).users.length, 2);
  // старая вкладка умеет менять только ник, внешность остаётся
  host.send({ t: 'name', name: 'Аня' });
  assert.equal((await guest.state((r) => r.users[0].name === 'Аня')).users[0].color, ann.color);

  // постоянный id переживает переподключение и не выдаёт cid
  guest.ws.close();
  const back = await app.join(id, 'guest');
  const again = await back.next('welcome');
  assert.notEqual(again.you, you);
  assert.equal(again.room.users.find((u) => u.ids.includes(again.you)).who, bad.who);
  assert.doesNotMatch(JSON.stringify(again), /"guest"[^}]*"who":"guest"|"cid"/);
});

test('сервер отклоняет загруженные картинки при входе и при смене профиля', async (t) => {
  const app = await boot(t);
  const id = await app.create(true);
  const host = await app.join(id, 'host', { avatar: PICTURE });
  assert.equal((await host.next('welcome')).room.users[0].avatar, undefined);
  host.send({ t: 'profile', avatar: 'voidcat' });
  await host.state((r) => r.users[0].avatar === 'voidcat');
  host.send({ t: 'profile', avatar: PICTURE, status: 'на месте' });
  const state = await host.state((r) => r.users[0].status === 'на месте');
  assert.equal(state.users[0].avatar, 'voidcat');
  host.send({ t: 'chat', text: 'привет' });
  const { msg } = await host.next('chat', (d) => d.msg.text === 'привет');
  assert.equal(msg.avatar, 'voidcat');
  assert.equal(msg.who, state.users[0].who);
  const lobby = await (await fetch(app.base + '/api/rooms')).text();
  assert.doesNotMatch(lobby, /px:/);
});

test('вторая вкладка меняет только своё поле, а новая внешность приходит и через вход', async (t) => {
  const app = await boot(t);
  const id = await app.create();
  const first = await app.join(id, 'host', { avatar: 'glare', color: '#f27aa6' });
  const second = await app.join(id, 'host', { avatar: 'glare', color: '#f27aa6' });
  const color = (await first.next('welcome')).room.users[0].color;
  first.send({ t: 'profile', avatar: 'ginger' });
  await second.state((r) => r.users[0].avatar === 'ginger');
  second.send({ t: 'profile', status: 'за чаем' });
  assert.equal((await first.state((r) => r.users[0].status)).users[0].avatar, 'ginger');
  // старое соединение ещё висит, а человек уже вернулся другим героем
  const third = await app.join(id, 'host', { avatar: 'wink', color: '#9fe870' });
  const { room } = await third.next('welcome');
  assert.equal(room.users.length, 1);
  assert.deepEqual([room.users[0].avatar, room.users[0].color, room.users[0].status], ['wink', color, 'за чаем']);
  // убрал статус, пока связи не было
  const fourth = await app.join(id, 'host', { status: '' });
  assert.ok(!(await fourth.next('welcome')).room.users[0].status);
});

test('цвета ников назначаются автоматически без повторов, перебор ников — одна строка в чате', async (t) => {
  const app = await boot(t);
  const id = await app.create();
  const host = await app.join(id, 'host');
  await host.next('welcome');
  const guests = [];
  for (let i = 0; i < 11; i++) guests.push(await app.join(id, 'g' + i));
  const { users } = await host.state((r) => r.users.length === 12);
  assert.equal(new Set(users.map((u) => u.color)).size, 12);
  for (const name of ['Искра', 'Турбо', 'Лаг']) host.send({ t: 'profile', name });
  await host.state((r) => r.users[0].name === 'Лаг');
  await new Promise((r) => setTimeout(r, 3200));
  const late = await app.join(id, 'late');
  const lines = (await late.next('welcome')).chat.filter((m) => m.text.includes('теперь')).map((m) => m.text);
  assert.deepEqual(lines, ['host теперь Лаг']);
});

test('частая смена профиля ограничена, но последняя доходит; счётчик добавленных видео переживает перезапуск', async (t) => {
  const saved = new Map();
  const store = { load: async () => [...saved.values()].filter(Boolean), put: async (id, data) => void saved.set(id, structuredClone(data)) };
  const app = await boot(t, { store });
  const id = await app.create();
  const host = await app.join(id);
  for (let i = 0; i < 40; i++) host.send({ t: 'profile', status: 'статус ' + i });
  await host.state((r) => r.users[0].status === 'статус 19');
  // лишнее не рассылается, но последнее значение не теряется
  assert.equal((await host.next('room')).room.users[0].status, 'статус 39');
  // передумал и вернулся к тому, что все и так видят: отложенное не должно это перебить
  for (let i = 0; i < 40; i++) host.send({ t: 'profile', avatar: i % 2 ? 'wink' : 'glare' });
  host.send({ t: 'chat', text: 'конец' });
  await host.next('chat', (d) => d.msg.text === 'конец');
  await new Promise((r) => setTimeout(r, 1700));
  host.send({ t: 'settings', title: 'ok' });
  assert.equal((await host.state((r) => r.settings.title === 'ok')).users[0].avatar, 'wink');
  for (const x of 'ab') host.send({ t: 'add', url: x.repeat(11) });
  await host.state((r) => r.users[0].added === 2);
  await app.close();
  const next = await boot(t, { store });
  const { room } = await (await next.join(id)).next('welcome');
  assert.equal(room.users[0].added, 2);
});
