// Снимки заменяют друг друга. Чат, подтверждения и системные события отправляются отдельно.
const SOFT = 256 * 1024;
export const MAX_BUFFER = 1024 * 1024;
export function outbox(ws, stats) {
  let pending;
  let timer;
  function flush() {
    timer = undefined;
    if (pending && ws.readyState === 1) send(pending, true);
  }
  function send(data, snapshot = false) {
    if (ws.readyState !== 1) return;
    stats.maxBuffer = Math.max(stats.maxBuffer, ws.bufferedAmount);
    if (ws.bufferedAmount + Buffer.byteLength(data) > MAX_BUFFER) {
      stats.dropped++;
      return ws.terminate();
    }
    if (snapshot) {
      pending = data;
      if (ws.bufferedAmount > SOFT) {
        timer ??= setTimeout(flush, 100);
        return;
      }
      pending = undefined;
    }
    ws.send(data);
  }
  ws.once('close', () => {
    clearTimeout(timer);
    pending = undefined;
  });
  return send;
}
