import { S } from './youtube.ts';

// Один запрос к iframe. Запоздалое время YouTube не должно стать позицией комнаты.
export function trackSeek(to: number, playing: boolean, retry = false, roomPos = to) {
  return { to, roomPos, playing, retry, at: performance.now(), firstFrame: 0, stableSince: 0 };
}

type Seek = ReturnType<typeof trackSeek>;

export function checkSeek(g: Seek, state: number, time: number, rate: number) {
  const now = performance.now();
  const age = now - g.at;
  // YouTube может показать цель ещё до того, как скачал первый кадр.
  // Проверяем и состояние, и реальное продвижение часов.
  const near = time >= g.to - 1.5 && time <= g.to + 1.5 + (g.playing ? age * rate / 1000 : 0);
  if (near && state === (g.playing ? S.PLAYING : S.PAUSED)) {
    if (!g.stableSince) {
      g.stableSince = now;
      g.firstFrame = time;
    }
    if (now - g.stableSince >= 750 && (!g.playing || time > g.firstFrame + 0.1)) return 'done';
  } else {
    g.stableSince = 0;
  }
  // Уже играет далеко от цели — команда потерялась. При буферизации
  // даём фрагменту загрузиться, иначе каждая перемотка обрывает предыдущую.
  const ignored = !near && (state === S.PLAYING || state === S.PAUSED);
  if (age < (ignored ? 2000 : 8000)) return 'wait';
  if (g.stableSince && now - g.stableSince < 1000) return 'wait';
  return g.retry ? 'stalled' : 'retry';
}
