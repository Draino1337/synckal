/** Загрузка YouTube IFrame API — один раз на всю страницу. */

declare global {
  interface Window {
    YT?: typeof YT;
    onYouTubeIframeAPIReady?: () => void;
  }
  // минимальные типы того, чем пользуемся
  namespace YT {
    interface Player {
      loadVideoById(o: { videoId: string; startSeconds?: number }): void;
      cueVideoById(o: { videoId: string; startSeconds?: number }): void;
      playVideo(): void;
      pauseVideo(): void;
      stopVideo(): void;
      seekTo(s: number, allowSeekAhead: boolean): void;
      getIframe?(): HTMLIFrameElement;
      getVideoData?(): { video_id?: string; isLive?: boolean };
      getCurrentTime(): number;
      getDuration(): number;
      getPlayerState(): number;
      getPlaybackRate(): number;
      setPlaybackRate(r: number): void;
      setVolume(v: number): void;
      mute(): void;
      unMute(): void;
      getVideoLoadedFraction(): number;
      loadModule(name: string): void;
      unloadModule(name: string): void;
      getPlaybackQuality(): string;
      getAvailableQualityLevels(): string[];
      setPlaybackQuality(q: string): void;
      destroy(): void;
    }
    interface PlayerEvent {
      target: Player;
      data: number;
    }
    const Player: new (el: HTMLElement, opts: Record<string, unknown>) => Player;
  }
}

let ready: Promise<typeof YT> | null = null;

export function loadYT(): Promise<typeof YT> {
  if (ready) return ready;
  const p = new Promise<typeof YT>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT!);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    // скрипт заблокирован или завис — отказ, а не вечное «Загружаем…»; следующий вход в комнату попробует заново
    const fail = () => {
      s.remove();
      reject(new Error('YouTube API не загрузился'));
    };
    s.onerror = fail;
    setTimeout(() => !window.YT?.Player && fail(), 20_000);
    document.head.appendChild(s);
  });
  ready = p;
  p.catch(() => ready === p && (ready = null));
  return p;
}

/** состояния плеера YouTube */
export const S = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

export const YT_ERRORS: Record<number, string> = {
  [-1]: 'Не удалось загрузить плеер YouTube — обнови страницу',
  2: 'Неверный id видео',
  5: 'Плеер не может воспроизвести это видео',
  100: 'Видео удалено или приватное',
  101: 'Автор запретил встраивать это видео',
  150: 'Автор запретил встраивать это видео',
};
