import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const PORT = 3918;
const join = async (msg) => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'join', room: 'restore-test', ...msg }));
  const w = await new Promise((r) => ws.on('message', (m) => JSON.parse(m).t === 'welcome' && r(JSON.parse(m))));
  return { ws, w };
};

test('после перезапуска комната восстанавливается со слов первого вернувшегося', async (t) => {
  const srv = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: String(PORT), RENDER_EXTERNAL_URL: '' } });
  t.after(() => srv.kill());
  await new Promise((r) => srv.stdout.on('data', r));

  const restore = {
    player: { videoId: 'dQw4w9WgXcQ', title: 'Песня', playing: true, pos: 42, rate: 1.5, rev: 7, item: 'abc' },
    queue: [{ videoId: 'jNQXAC9IVRw', title: 'Зоопарк', by: 'Шепард', color: '#b8a7f0' }, { videoId: 'aaaaaaaaaaa', title: 'y', color: 'url(x)' }, { videoId: '<script>', title: 'x' }, null],
    settings: { open: false, title: 'Киновечер' },
    was: { role: 'user' },
  };
  const a = await join({ cid: 'a', name: 'Аня', restore });
  assert.equal(a.w.room.player.videoId, 'dQw4w9WgXcQ');
  assert.equal(a.w.room.player.rev, 8);
  assert.ok(a.w.room.player.pos >= 42 && a.w.room.player.pos < 44);
  assert.deepEqual(a.w.room.queue.map((q) => q.videoId), ['jNQXAC9IVRw', 'aaaaaaaaaaa']);
  assert.deepEqual(a.w.room.queue.map((q) => q.color), ['#b8a7f0', undefined]); // цвет — только из палитры
  assert.equal(a.w.room.settings.title, 'Киновечер');
  assert.equal(a.w.chat.at(-1).text, 'Сервер обновился — комната восстановлена');

  // бывший ведущий возвращает себе корону; комната уже есть — его restore не перезаписывает её
  const b = await join({ cid: 'b', name: 'Боря', restore: { player: { videoId: 'aaaaaaaaaaa' }, was: { role: 'leader', creator: true } } });
  assert.equal(b.w.room.player.videoId, 'dQw4w9WgXcQ');
  const lead = b.w.room.users.find((u) => u.role === 'leader');
  assert.equal(lead.name, 'Боря');
  assert.equal(lead.creator, true);
  // Боря перезагрузил страницу: в чате ни «выходит», ни второго «заходит»
  b.ws.close();
  await new Promise((r) => b.ws.on('close', r));
  const b2 = await join({ cid: 'b', name: 'Боря' });
  assert.deepEqual(b2.w.chat.filter((m) => m.text.startsWith('Боря')).map((m) => m.text), ['Боря заходит в комнату']);
  a.ws.close();
  b2.ws.close();
});
