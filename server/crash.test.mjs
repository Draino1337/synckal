import test from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './fixture.mjs';
import net from 'node:net';
import { WebSocket } from 'ws';

const raw = (port, line) =>
  new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`${line}\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let out = '';
    s.on('data', (b) => (out += b));
    s.on('close', () => resolve(out.split('\r\n')[0]));
    s.on('error', () => resolve(''));
  });

test('кривой ввод не роняет сервер', async (t) => {
  const { base, port, create } = await boot(t);
  const room = await create();
  assert.match(await raw(port, 'GET // HTTP/1.1'), / 400 /);
  assert.match(await raw(port, 'GET /%00 HTTP/1.1'), / 400 /);
  assert.match(await raw(port, 'GET /../dist2/x HTTP/1.1'), / (400|404) /);

  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'join', room, protocol: 2, cid: { toString: null }, name: { toString: null } }));
  const welcome = await new Promise((r) => ws.on('message', (m) => JSON.parse(m).t === 'welcome' && r(JSON.parse(m))));
  assert.equal(welcome.room.users[0].name, 'Гость');
  ws.send(JSON.stringify({ t: 'add', url: { toString: null } }));
  const first = new Promise((r) =>
    ws.on('message', (m) => {
      const d = JSON.parse(m);
      if (d.t === 'room' && d.room.player.item) r(d.room.player.item);
    }),
  );
  ws.send(JSON.stringify({ t: 'add', url: 'aaaaaaaaaaa' }));
  const item = await first;
  const pos = new Promise((r) =>
    ws.on('message', (m) => JSON.parse(m).t === 'room' && JSON.parse(m).room.player.pos > 0 && r(JSON.parse(m).room.player.pos)),
  );
  ws.send(JSON.stringify({ t: 'seek', pos: 123, item: 'old-item' }));
  ws.send(JSON.stringify({ t: 'seek', pos: 7, item }));
  assert.equal(await pos, 7);
  ws.close();

  const r = await fetch(base + '/api/rooms');
  assert.equal(r.status, 200);
  // незнакомый адрес — не «200, всё хорошо» (404, или 500, если фронтенд не собран); комната и главная — не 404
  const st = async (p) => (await fetch(`${base}${p}`)).status;
  assert.notEqual(await st('/no-such-page'), 200);
  assert.notEqual(await st('/r/abc'), 404);
  assert.notEqual(await st('/'), 404);
});

test('управляющие символы и половинка эмодзи не доходят до сохранения: PostgreSQL их не принимает', async (t) => {
  const { create, join } = await boot(t);
  const host = await join(await create());
  host.send({ t: 'settings', title: 'ки\u0000но\u202e\ud83d' });
  assert.equal((await host.state((r) => r.settings.title)).settings.title, 'ки но \ufffd');
});

test('ник из невидимых знаков не проходит, соединение без входа в комнату закрывается', async (t) => {
  const { port, create, join } = await boot(t, { joinWait: 60 });
  const host = await join(await create(), 'host', { name: '\u200b\u2060\ufeff' });
  assert.equal((await host.next('welcome')).room.users[0].name, 'Гость');
  const silent = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((r) => silent.on('close', r));
  assert.equal(host.ws.readyState, WebSocket.OPEN);
});

test('у главной и комнаты свои адреса для поисковика, заголовки безопасности на месте', async (t) => {
  const { base, create } = await boot(t);
  const id = await create();
  const canonical = async (p) => (await (await fetch(base + p)).text()).match(/rel="canonical" href="([^"]*)/)?.[1];
  assert.equal(await canonical('/'), 'https://divan.watch/');
  assert.equal(await canonical('/r/' + id), 'https://divan.watch/r/' + id);
  const { headers } = await fetch(base + '/');
  assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(headers.get('permissions-policy'), /camera=\(\), microphone=\(\)/);
  assert.match(headers.get('content-security-policy'), /form-action 'self'/);
});
