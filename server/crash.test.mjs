import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { WebSocket } from 'ws';

const PORT = 3917;
const raw = (line) =>
  new Promise((resolve) => {
    const s = net.connect(PORT, '127.0.0.1', () => s.write(`${line}\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let out = '';
    s.on('data', (b) => (out += b));
    s.on('close', () => resolve(out.split('\r\n')[0]));
    s.on('error', () => resolve(''));
  });

test('кривой ввод не роняет сервер', async (t) => {
  const srv = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: String(PORT), RENDER_EXTERNAL_URL: '' } });
  t.after(() => srv.kill());
  await new Promise((r) => srv.stdout.on('data', r));

  assert.match(await raw('GET // HTTP/1.1'), / 400 /);
  assert.match(await raw('GET /%00 HTTP/1.1'), / 400 /);
  assert.match(await raw('GET /../dist2/x HTTP/1.1'), / (400|404) /);

  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'join', room: 'crash-test', cid: { toString: null }, name: { toString: null } }));
  const welcome = await new Promise((r) => ws.on('message', (m) => JSON.parse(m).t === 'welcome' && r(JSON.parse(m))));
  assert.equal(welcome.room.users[0].name, 'Гость');
  ws.send(JSON.stringify({ t: 'add', url: { toString: null } }));

  // перемотка, отправленная для другого ролика, не применяется; для текущего — применяется
  const pos = new Promise((r) => ws.on('message', (m) => JSON.parse(m).t === 'room' && JSON.parse(m).room.player.pos > 0 && r(JSON.parse(m).room.player.pos)));
  ws.send(JSON.stringify({ t: 'seek', pos: 123, item: 'old-item' }));
  ws.send(JSON.stringify({ t: 'seek', pos: 7, item: null }));
  assert.equal(await pos, 7);
  ws.close();

  assert.equal(srv.exitCode, null);
  const r = await fetch(`http://127.0.0.1:${PORT}/api/rooms`);
  assert.equal(r.status, 200);
  // незнакомый адрес — не «200, всё хорошо» (404, или 500, если фронтенд не собран); комната и главная — не 404
  const st = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).status;
  assert.notEqual(await st('/no-such-page'), 200);
  assert.notEqual(await st('/r/abc'), 404);
  assert.notEqual(await st('/'), 404);
});
