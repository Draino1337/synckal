import test from 'node:test';
import assert from 'node:assert/strict';
import { liveStatus } from './index.mjs';
import { boot } from './fixture.mjs';

test('YouTube различает эфир, прошедшую трансляцию и обычное видео', () => {
  const page = (videoDetails, liveBroadcastDetails) => {
    const data = { videoDetails, microformat: { playerMicroformatRenderer: { liveBroadcastDetails } } };
    return 'var ytInitialPlayerResponse = ' + JSON.stringify(data) + ';var meta = document.createElement("meta");</script>';
  };
  assert.equal(liveStatus(page({ isLiveContent: true }, { isLiveNow: true })), true);
  assert.equal(liveStatus(page({ isLiveContent: true }, { endTimestamp: '2026-04-12T00:00:00Z' })), false);
  assert.equal(liveStatus(page({ isLiveContent: false })), false);
  assert.equal(liveStatus(page({ isLiveContent: true }, { isLiveNow: false })), null);
  assert.equal(liveStatus('missing'), null);
});

test('общая метка эфира, защищённое управление и единственный переход в очереди', async (t) => {
  const app = await boot(t, { info: async (id) => ({ live: id === 'livechannel', sponsor: [] }) });
  const id = await app.create();
  const host = await app.join(id);
  const guest = await app.join(id, 'guest');
  await guest.next('welcome');
  host.send({ t: 'settings', open: false });
  host.send({ t: 'add', url: 'https://youtu.be/livechannel' });
  const { player: { item, rev } } = await host.state((r) => r.player.live);
  guest.send({ t: 'live', item, rev, pos: 500 });
  await guest.next('error');
  host.send({ t: 'live', item, rev, pos: 3600 });
  await guest.state((r) => r.player.pos === 3600);
  host.send({ t: 'seek', item, pos: 3 });
  host.send({ t: 'rate', item, rate: 2 });
  host.send({ t: 'add', url: 'aaaaaaaaaaa' });
  host.send({ t: 'add', url: 'bbbbbbbbbbb' });
  const { player } = await host.state((r) => r.queue.length === 2);
  assert.equal(player.pos, 3600);
  assert.equal(player.rate, 1);
  for (let i = 0; i < 2; i++) host.send({ t: 'ended', item, rev: player.rev });
  const next = await guest.state((r) => r.player.videoId === 'aaaaaaaaaaa');
  assert.equal(next.player.live, false);
  assert.equal(next.queue.length, 1);
});
