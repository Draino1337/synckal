import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createServer } from './index.mjs';

export async function boot(t, options = {}) {
  const app = await createServer({
    dist: process.cwd(),
    store: { load: async () => [], put() {} },
    metadata: async (id) => ({ title: id, author: '' }),
    info: async () => ({ sponsor: [] }),
    ...options,
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const port = app.server.address().port;
  const base = 'http://127.0.0.1:' + port;
  let closing;
  const close = () => (closing ??= app.close());
  t.after(close);
  async function create(listed = false) {
    const r = await fetch(base + '/api/new', { method: 'POST', headers: { 'x-client-id': 'host', 'x-room-listed': listed ? '1' : '0' } });
    if (!r.ok) throw Error('create ' + r.status);
    return (await r.json()).room;
  }
  async function join(room, cid = 'host', extra = {}) {
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws');
    const queue = [];
    let check;
    ws.on('message', (raw) => {
      queue.push(JSON.parse(raw));
      check?.();
    });
    await once(ws, 'open');
    const send = (data) => ws.send(JSON.stringify(data));
    send({ t: 'join', room, protocol: 2, cid, name: cid, ...extra });
    function next(type, matches = () => true) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('timeout ' + type + ': ' + queue.map((d) => d.t))), 2500);
        check = () => {
          const i = queue.findIndex((d) => d.t === type && matches(d));
          if (i === -1) return;
          check = null;
          clearTimeout(timer);
          resolve(queue.splice(0, i + 1)[i]);
        };
        check();
      });
    }
    return { send, next, ws, state: async (fn) => (await next('room', (d) => fn(d.room))).room };
  }
  return { base, port, close, create, join };
}
