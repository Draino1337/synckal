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
