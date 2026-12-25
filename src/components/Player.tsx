import { AmbientLight } from './AmbientLight.tsx';
import { checkSeek, trackSeek } from '../lib/seek.ts';
import { VideoReveal } from './VideoReveal.tsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { expectedPos, type PlayerState } from '../lib/room.ts';
import { loadYT, S, YT_ERRORS } from '../lib/youtube.ts';
import { fmtTime, store } from '../lib/util.ts';
import { EmptyPlayer } from './EmptyPlayer.tsx';
import { Icon } from './Icon.tsx';
import { storyFrame, type VideoInfo } from '../lib/videoInfo.ts';
import { QualityButton, QualityHint, QualityPanel } from './Quality.tsx';

interface Props {
  player: PlayerState;
  serverNow: () => number;
  canControl: boolean;
  send: (m: Record<string, unknown>) => void;
  notify: (text: string) => void;
  info: VideoInfo | null;
  invite: () => void;
  copied: boolean;
  onDur?: (d: number) => void; // длина видео наружу — для карточки «сейчас» в очереди
}

// Рассинхрон при воспроизведении (getCurrentTime точен до ~0,04 с):
const DRIFT_OK = 0.05; // с — ближе этого считаем, что идём вровень
const DRIFT_NUDGE = 0.1; // дальше — догоняем, чуть меняя скорость (YouTube принимает шаг 0,05)
const DRIFT_SEEK = 3; // дальше — перематываем: скоростью догонять слишком долго
const DRIFT_HARD = 0.5; // после действия в комнате (пауза, перемотка) перематываем уже с этого
const DRIFT_PAUSED = 0.15; // на паузе перемотка ничего не стоит — выравниваем точнее

/**
 * Плеер YouTube без родных кнопок: управление своё, чтобы любое действие уходило на сервер
 * и не путалось с подстройкой. Раз в 250 мс сверяем плеер с состоянием комнаты:
 * то ли видео, играет/пауза, скорость, позиция (с поправкой на серверные часы).
 */
export function Player({ player, serverNow, canControl, send, notify, info, onDur, invite, copied }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const yt = useRef<YT.Player | null>(null);
  const [ready, setReady] = useState(false);
  // Своё действие (пауза, перемотка) применяем сразу и держим, пока сервер не пришлёт новое состояние
  // комнаты (новый rev). Ответа нет — не откатываемся, а повторяем действие: сообщение могло потеряться,
  // пока связь обрывалась (раньше через 3 с без ответа плеер возвращался туда, откуда перематывали)
  const optimistic = useRef<{ base: number; s: PlayerState; msg: Record<string, unknown>; sent: number; until: number } | null>(null);
  const roomP = useRef(player);
  roomP.current = player;
  const canRef = useRef(canControl);
  canRef.current = canControl;
  /** по чему играем: своё действие, пока сервер его не подтвердил, иначе — состояние комнаты */
  const pick = () => {
    const o = optimistic.current;
    if (o && (o.base !== roomP.current.rev || !canRef.current || Date.now() > o.until)) optimistic.current = null;
    return optimistic.current?.s ?? roomP.current;
  };
  const P = useRef(player);
  P.current = pick();
  const sendRef = useRef(send);
  sendRef.current = send;
  const adsRef = useRef<[number, number][]>([]); // рекламные вставки — их всегда пропускаем
  adsRef.current = info?.sponsor ?? [];

  const loaded = useRef<string | null>(null); // какое видео сейчас в плеере
  const cuedAt = useRef(0); // с какой секунды «заряжено» видео на паузе
  const lastSeek = useRef(0);
  const forceSeek = useRef(false); // что-то поменялось в комнате — расхождение исправляем перемоткой, а не скоростью
  const seekLead = useRef(0.3); // с — на сколько перематывать вперёд: пока видео догружается, остальные уходят дальше
  const measureLead = useRef(false);
  const nudging = useRef(false);
  const seekTarget = useRef<ReturnType<typeof trackSeek> | null>(null);
  const [stalled, setStalled] = useState(false);
  const [instance, setInstance] = useState(0);
  const lastCorrection = useRef(0);
  const seekP = (p: YT.Player, to: number, retry = false) => {
    const s = P.current;
    seekTarget.current = s.live ? null : trackSeek(to, s.playing, retry, expectedPos(s, serverNow()));
    setStalled(false);
    lastSeek.current = Date.now();
    p.seekTo(to, true);
    setCur(to);
  };
  // Не передаём устаревшее время iframe на сервер при паузе или следующей перемотке.
  const playerTime = (p: YT.Player) => seekTarget.current?.to ?? p.getCurrentTime();
  const started = useRef<string | null>(null);
  const lastEnd = useRef({ rev: -1, at: 0 });
  const reportEnd = (s: PlayerState) => {
    if (!canRef.current || !s.playing || !s.item || loaded.current !== s.item) return;
    if (lastEnd.current.rev === s.rev && Date.now() - lastEnd.current.at < 2000) return;
    lastEnd.current = { rev: s.rev, at: Date.now() };
    sendRef.current({ t: 'ended', item: s.item, rev: s.rev });
  };
  const playSince = useRef(0); // когда начали безуспешно запускать воспроизведение
  const errorRef = useRef<number | null>(null);

  const [error, setError] = useState<number | null>(null);
  const [blocked, setBlocked] = useState(false); // браузер не дал включить звук — играем без звука
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  // у эфира длина растёт всё время и никому не нужна: не перерисовываем из-за неё всю комнату
  const shownDur = player.live ? 0 : dur;
  useEffect(() => onDur?.(shownDur), [shownDur, onDur]);
  const [buf, setBuf] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);
  const seekEl = useRef<HTMLDivElement>(null);
  const [hoverX, setHoverX] = useState<number | null>(null); // где мышь над дорожкой (px от левого края)
  // тянем ли ползунок: отпустить мышь можно где угодно (под дорожкой, на кнопках) — ловим это на всём окне,
  // иначе «перетаскивание» зависало и превью застревало на текущей позиции
  const [dragging, setDragging] = useState(false);
  const scrubRef = useRef<number | null>(null);
  useEffect(() => {
    scrubRef.current = null;
    setScrub(null);
    setDragging(false);
  }, [player.item, canControl]);
  const [vol, setVol] = useState(() => Number(store.get('vol') ?? 80));
  const [muted, setMuted] = useState(() => store.get('muted') === '1');
  const [full, setFull] = useState(false);
  // субтитры по умолчанию выключены: YouTube сам включает их по настройкам аккаунта/браузера
  const [cc, setCc] = useState(() => store.get('cc') === '1');
  const ccRef = useRef(cc);
  ccRef.current = cc;
  const [ytState, setYtState] = useState<number>(S.UNSTARTED);
  const [settingsItem, setSettingsItem] = useState<string | null>(null);
  const native = settingsItem !== null && settingsItem === player.item && error === null;
  const [actual, setActual] = useState('');
  const bar = useRef<HTMLDivElement>(null);
  const [playingItem, setPlayingItem] = useState<string | null>(null);
  useEffect(() => {
    setSettingsItem(null);
    setActual('');
  }, [player.item]);

  /** включает/выключает модуль субтитров; YouTube грузит его заново с каждым видео, поэтому зовём часто */
  const applyCc = useCallback(() => {
    const p = yt.current;
    if (!p) return;
    try {
      if (ccRef.current) p.loadModule('captions');
      else {
        p.unloadModule('captions');
        p.unloadModule('cc');
      }
    } catch {
      /* модуль ещё не готов — повторим на следующем событии */
    }
  }, []);

  const fail = (code: number | null) => {
    errorRef.current = code;
    setError(code);
  };

  // Ручное восстановление только на этом устройстве, без команд в комнату.
  const restart = () => {
    setSettingsItem(null);
    setStalled(false);
    setReady(false);
    setWaiting(false);
    setActual('');
    fail(null);
    setInstance(i => i + 1);
  };

  useEffect(() => {
    let dead = false;
    const el = host.current!;
    loadYT().then((YT) => {
      if (dead) return;
      const div = document.createElement('div');
      el.appendChild(div);
      yt.current = new YT.Player(div, {
        width: '100%',
        height: '100%',
        playerVars: {
          controls: 1,
          hl: 'ru',
          disablekb: 1,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          fs: 0,
          modestbranding: 1,
          cc_load_policy: ccRef.current ? 1 : 0,
          origin: location.origin,
        },
        events: {
          onReady: () => !dead && setReady(true),
          // модуль субтитров подгрузился — сразу применяем выбор
          onApiChange: () => !dead && applyCc(),
          onStateChange: (e: YT.PlayerEvent) => {
            if (dead) return;
            setYtState(e.data);
            if (e.data === S.PLAYING) {
              started.current = loaded.current;
              setPlayingItem(loaded.current);
              fail(null);
              applyCc();
              applyVol(); // новое видео может прийти со своей громкостью
            }
            if (e.data === S.ENDED) {
              const s = P.current;
              // запоздавший конец прошлого ролика: комната уже на новом, и до его конца далеко — не пропускаем
              const d = e.target.getDuration();
              if (s.live ? started.current !== s.item : d > 0 && expectedPos(s, serverNow()) < d - 5) return;
              reportEnd(s);
            }
          },
          onPlaybackQualityChange: (e: { data: string }) => !dead && setActual(e.data),
          onError: (e: YT.PlayerEvent) => !dead && fail(e.data),
          onAutoplayBlocked: () => !dead && setBlocked(true),
        },
      });
    }, () => !dead && fail(-1));
    return () => {
      dead = true;
      yt.current?.destroy();
      yt.current = null;
      loaded.current = null;
      el.innerHTML = '';
    };
  }, [instance]);

  // У длинных эфиров getDuration() может на час опережать доступную
  // запись. Используем границу DVR из обновлений именно нашего iframe.
  const progress = useRef<{ edge: number; at: number; seek: boolean; origin?: number } | null>(null);
  const [delay, setDelay] = useState<number | null>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube.com' || !event.source || event.source !== yt.current?.getIframe?.().contentWindow) return;
      if (typeof event.data !== 'string' || !event.data.includes('progressState')) return;
      try {
        const state = JSON.parse(event.data)?.info?.progressState;
        if (!Number.isFinite(state?.seekableEnd) || state.seekableEnd <= 0) return;
        const prev = progress.current;
        const at = performance.now();
        const edge = state.seekableEnd;
        // seekableEnd обновляется рывками, а время приёма кадра даёт
        // непрерывную оценку задержки даже во время общей паузы.
        const origin = state.ingestionTime - state.current;
        progress.current = {
          edge,
          at: prev && prev.edge === edge ? prev.at : at,
          seek: state.allowSeeking !== false,
          origin: Number.isFinite(origin) && state.ingestionTime > 0 ? origin : undefined,
        };
      } catch { /* постороннее сообщение iframe */ }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  const liveEdge = (p: YT.Player) => {
    const state = progress.current;
    if (state) return state.edge + (performance.now() - state.at) / 1000;
    return p.getDuration();
  };

  const holding = useRef(false);
  const detected = useRef<{ item: string | null; duration: number; sent: number } | null>(null);
  const sync = useCallback(() => {
    const p = yt.current;
    if (!p || !ready) return;
    const s = P.current;
    if (!s.videoId) {
      if (loaded.current) {
        p.stopVideo();
        loaded.current = null;
      }
      return;
    }
    const want = expectedPos(s, serverNow());

    // новое видео
    if (loaded.current !== s.item) {
      loaded.current = s.item;
      started.current = null;
      holding.current = false;
      progress.current = null;
      setDelay(null);
      seekTarget.current = null;
      lastCorrection.current = 0;
      measureLead.current = false;
      setStalled(false);
      fail(null);
      lastSeek.current = Date.now();
      if (s.playing) {
        if (!s.live && want > 1) seekTarget.current = trackSeek(want, true);
        // Без явного нуля YouTube сам начинает у края прямого эфира.
        p.loadVideoById(s.live || (!s.pos && want < 1) ? { videoId: s.videoId } : { videoId: s.videoId, startSeconds: want });
        playSince.current = Date.now();
      } else {
        p.cueVideoById({ videoId: s.videoId, startSeconds: want });
        cuedAt.current = want;
      }
      return;
    }
    if (errorRef.current !== null) return;

    const setRate = (r: number) => Math.abs(p.getPlaybackRate() - r) > 0.01 && p.setPlaybackRate(r);
    const st = p.getPlayerState();
    const t = p.getCurrentTime();
    const d = p.getDuration();
    // Некоторые watch-ссылки не содержат /live/. Если страница YouTube недоступна
    // серверу, сверяем флаг плеера и рост длительности уже запущенного видео.
    if (s.playing && st === S.PLAYING && d > 0 && canRef.current && (!s.live || !s.pos)) {
      const data = p.getVideoData?.();
      if (!detected.current || detected.current.item !== s.item)
        detected.current = { item: s.item, duration: d, sent: 0 };
      const probe = detected.current;
      if (s.live || (data?.video_id === s.videoId && data.isLive) || (data?.isLive == null && d > probe.duration + 3)) {
        if (Date.now() - probe.sent > 3000) {
          probe.sent = Date.now();
          sendRef.current({ t: 'live', pos: t || liveEdge(p), at: serverNow(), item: s.item, rev: s.rev });
        }
        return;
      }
    }
    const hard = forceSeek.current;
    // После буферизации повторно сверяемся с часами комнаты.
    if (!s.live || !s.playing || st === S.PLAYING) forceSeek.current = false;

    if (s.playing && s.live && st === S.ENDED && started.current === s.item) return reportEnd(s);
    if (s.playing && !s.live && d > 0 && want > d + 2) return reportEnd(s);

    const pending = seekTarget.current;
    if (pending) {
      const elapsed = (performance.now() - pending.at) / 1000;
      const projected = pending.roomPos + (pending.playing ? elapsed * s.rate : 0);
      // Подтверждение той же перемотки не должно обрывать загрузку.
      // Новая команда из комнаты всегда важнее локального восстановления.
      if (!s.live && !s.playing && pending.playing && Math.abs(want - pending.to) < DRIFT_PAUSED) {
        p.pauseVideo();
        seekTarget.current = trackSeek(want, false);
        setStalled(false);
        return;
      }
      const changed = hard && Math.abs(want - projected) > DRIFT_HARD;
      if (!s.live && changed && pending.playing === s.playing && Math.abs(want - t) <= DRIFT_HARD) {
        // Возврат на исходную секунду до загрузки: отменяем старый запрос,
        // даже если iframe пока показывает именно нужное время.
        seekP(p, want);
        return;
      }
      if (!s.live && pending.playing === s.playing && !changed) {
        const result = checkSeek(pending, st, t, s.rate);
        if (result !== 'done') {
          if (s.playing && (st === S.PAUSED || st === S.CUED)) p.playVideo();
          if (!s.playing && st === S.PLAYING) p.pauseVideo();
          if (result === 'retry') seekP(p, want, true);
          if (result === 'stalled') setStalled(true);
          return;
        }
      }
      seekTarget.current = null;
      setStalled(false);
    }
    if (s.playing) {
      // YouTube перематывает к ближайшему ключевому кадру. Зрителя,
      // опередившего остальных, ненадолго придерживаем без общей паузы.
      if (s.live && s.pos && progress.current?.seek !== false && t - want < 12 &&
          (st === S.PLAYING || (holding.current && st === S.PAUSED)) && t - want > (holding.current ? 0.12 : 4)) {
        if (!holding.current) p.pauseVideo();
        holding.current = true;
        return;
      }
      holding.current = false;
      if (st !== S.PLAYING && st !== S.BUFFERING) {
        if (!s.live && st === S.ENDED && d > 0 && want >= d - 1) return reportEnd(s);
        p.playVideo();
        if (!playSince.current) playSince.current = Date.now();
        else if (Date.now() - playSince.current > 2500) {
          // не запускается — скорее всего, запрет автозапуска со звуком: включаем без звука
          p.mute();
          setBlocked(true);
        }
      } else playSince.current = 0;
      if (s.live) {
        if (st !== S.PLAYING || !d || !s.pos || progress.current?.seek === false) return;
        const edge = liveEdge(p);
        // Без данных DVR доверяем общей метке, даже если локально
        // плеер застрял далеко в прошлом.
        const target = progress.current ? Math.min(edge, Math.max(edge - 12, want)) : want;
        const drift = target - t;
        // При небольшом отставании догоняем без скачка, если плеер это позволяет.
        // Повторный seek ограничен, когда YouTube не даёт перемотать эфир.
        if (Math.abs(drift) > (hard ? 2 : 6) && (hard || Date.now() - lastSeek.current > 15000)) {
          p.seekTo(target, true);
          lastSeek.current = Date.now();
        }
        const diff = want - t;
        setRate(Math.abs(diff) < 0.35 || Math.abs(diff) > 12 ? 1 : diff > 0 ? 1.25 : 0.75);
        return;
      }
      // Рекламу, которую сервер пропустит (в неё не перематывали вручную — то же правило, что на сервере),
      // перескакиваем сами, как только до неё дошли: не ждём перемотки от сервера и не заезжаем в неё.
      // Расхождение считаем по времени «без рекламы», иначе плеер, уже перескочивший вставку,
      // считался бы убежавшим вперёд и его вернули бы обратно в рекламу.
      const ads = adsRef.current.filter(([a, b]) => a > s.pos - 1 && b > s.pos + 0.5);
      const noAds = (x: number) => {
        let cut = 0;
        for (const [a, b] of ads) {
          if (x >= b) cut += b - a;
          else if (x > a) return a - cut;
        }
        return x - cut;
      };
      const withAds = (y: number) => {
        let x = y;
        for (const [a, b] of ads) if (x >= a) x += b - a;
        return x;
      };
      const diff = noAds(want) - noAds(t); // > 0 — отстаём
      // первый кадр после перемотки показывает, хватило ли упреждения: поправляем его на будущее
      if (measureLead.current && st === S.PLAYING && Date.now() - lastSeek.current > 500) {
        measureLead.current = false;
        if (Math.abs(diff) < DRIFT_SEEK) seekLead.current = Math.min(2, Math.max(0, seekLead.current + diff));
      }
      const gap = Date.now() - lastSeek.current;
      // Если догоняющая перемотка сама долго грузилась, даём ролику поиграть
      // и сокращаем небольшой разрыв скоростью, без цикла новых загрузок.
      const catchingUp = !hard && Date.now() - lastCorrection.current < 20_000 && Math.abs(diff) < 12;
      if (!catchingUp && Math.abs(diff) > (hard ? DRIFT_HARD : DRIFT_SEEK) && (hard || gap > (st === S.BUFFERING ? 6000 : 2000))) {
        lastCorrection.current = hard ? 0 : Date.now();
        seekP(p, withAds(noAds(want) + seekLead.current * s.rate));
        measureLead.current = true;
        nudging.current = false;
        setRate(s.rate);
        return;
      }
      // вставку проверяем после перемотки комнаты: если комнату только что перемотали,
      // сначала идём за ней, а не перескакиваем рекламу там, где плеер был до этого
      const ad = st === S.PLAYING && ads.find(([a, b]) => t >= a && t < b - 0.5);
      if (ad) {
        seekP(p, ad[1]);
        measureLead.current = false;
        return;
      }
      // небольшое расхождение догоняем скоростью: без скачка и догрузки, на слух незаметно
      let rate = s.rate;
      if (st === S.PLAYING && (Math.abs(diff) > DRIFT_NUDGE || (nudging.current && Math.abs(diff) > DRIFT_OK))) {
        const k = catchingUp && diff > 1 ? 0.25 : Math.abs(diff) > 0.6 ? 0.1 : 0.05;
        rate = Math.min(2, Math.max(0.25, Math.round(s.rate * (1 + Math.sign(diff) * k) * 20) / 20));
      }
      nudging.current = rate !== s.rate;
      setRate(rate);
    } else {
      holding.current = false;
      playSince.current = 0;
      nudging.current = false;
      setRate(s.rate);
      if (st === S.CUED || st === S.UNSTARTED) {
        // на «заряженном» видео seekTo запустил бы воспроизведение — перезаряжаем с нужной секунды
        if (Math.abs(cuedAt.current - want) > DRIFT_PAUSED) {
          p.cueVideoById({ videoId: s.videoId, startSeconds: want });
          cuedAt.current = want;
        }
        return;
      }
      if (st === S.PLAYING || st === S.BUFFERING) p.pauseVideo();
      // Небольшую разницу на паузе в эфире оставляем: seek может отбросить на несколько секунд к ключевому кадру.
      const shouldSeek = s.live
        ? hard && progress.current?.seek !== false && Math.abs(t - want) > 2
        : Math.abs(t - want) > DRIFT_PAUSED && (hard || Date.now() - lastSeek.current > 600);
      if (shouldSeek) seekP(p, want);
    }
  }, [ready, serverNow]);

  // изменение в комнате — сверяемся сразу, не дожидаясь тика
  useEffect(() => {
    forceSeek.current = true;
    sync();
  }, [player.rev, player.videoId, canControl, sync]);

  // тик: подстройка и обновление полосы времени
  useEffect(() => {
    const id = setInterval(() => {
      P.current = pick();
      // своё действие сервер не подтвердил за 2 с — повторяем, с позицией на сейчас. По base сервер
      // применит повтор, только если комната с тех пор не менялась: дважды одно действие не сработает
      const o = optimistic.current;
      if (o && Date.now() - o.sent > 2000) {
        o.sent = Date.now();
        const now = serverNow();
        sendRef.current({ ...o.msg, pos: expectedPos(o.s, now), at: now, base: o.base });
      }
      sync();
      const p = yt.current;
      if (!p || !ready || !loaded.current) {
        setCur(0);
        setDur(0);
        return;
      }
      const s = P.current;
      const st = p.getPlayerState();
      const cued = st === S.CUED || st === S.UNSTARTED;
      setCur(cued && !seekTarget.current ? expectedPos(s, serverNow()) : playerTime(p) || 0);
      setDur(p.getDuration() || 0);
      if (s.live) {
        const current = p.getCurrentTime();
        const origin = progress.current?.origin;
        const latency = origin ? serverNow() / 1000 - origin - current : NaN;
        const seconds = latency >= 0 && latency < 86400 ? latency : liveEdge(p) - current;
        setDelay(current > 0 && Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : null);
      }
      setBuf(p.getVideoLoadedFraction() || 0);
      setWaiting(s.playing && st === S.BUFFERING);
      setYtState(st);
      const q = p.getPlaybackQuality?.();
      if (q && started.current === s.item) setActual(q);
    }, 250);
    return () => clearInterval(id);
  }, [sync, ready, serverNow]);

  // громкость — у каждого своя. Ползунок на нуле = без звука: setVolume(0) YouTube соблюдает не всегда
  const volRef = useRef({ vol, silent: muted || blocked || vol === 0 });
  volRef.current = { vol, silent: muted || blocked || vol === 0 };
  const applyVol = useCallback(() => {
    const p = yt.current;
    if (!p) return;
    const { vol: v, silent } = volRef.current;
    p.setVolume(v);
    if (silent) p.mute();
    else p.unMute();
  }, []);
  useEffect(() => {
    if (!ready) return;
    applyVol();
    store.set('vol', String(vol));
    store.set('muted', muted ? '1' : '0');
  }, [vol, muted, blocked, ready, applyVol]);

  useEffect(() => {
    store.set('cc', cc ? '1' : '0');
    if (ready) applyCc();
  }, [cc, ready, applyCc]);

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const localPos = () => {
    const p = yt.current;
    const st = p?.getPlayerState();
    return p && st !== S.CUED && st !== S.UNSTARTED ? playerTime(p) : expectedPos(P.current, serverNow());
  };
  const guard = () => {
    if (!canControl) notify('Управлять плеером может только ведущий или модератор');
    return canControl && !!P.current.videoId;
  };
  /** отправляет действие на сервер и сразу применяет его у себя */
  const act = (msg: Record<string, unknown>, patch: Partial<PlayerState>) => {
    const s = P.current;
    const now = serverNow();
    const next = { ...s, pos: expectedPos(s, now), ...patch, at: now };
    const m = { ...msg, at: now, item: s.item }; // когда нажали: сервер сдвинет позицию на время, пока сообщение шло
    // через 45 с без ответа сдаёмся: молча умершее соединение к этому времени уже заменилось бы новым (до 20 с)
    optimistic.current = { base: player.rev, s: next, msg: m, sent: Date.now(), until: Date.now() + 45_000 };
    P.current = next;
    send(m);
    forceSeek.current = true;
    sync();
  };
  const returnLive = () => {
    const s = P.current;
    if (!s.live || !s.item) return;
    if (canControl) {
      const p = yt.current;
      const edge = p ? Math.max(liveEdge(p), p.getCurrentTime()) : 0;
      send({ t: 'play', item: s.item, edge, at: serverNow() });
    } else if (s.playing) resync();
  };
  const toggle = () => {
    if (!guard()) return;
    const pos = localPos();
    const playing = !P.current.playing;
    if (playing && P.current.live) return returnLive();
    act({ t: playing ? 'play' : 'pause', pos }, { playing, pos });
  };
  const seekTo = (to: number) => {
    if (P.current.live) return;
    if (!guard()) return;
    const pos = Math.max(0, Math.min(to, dur || to));
    act({ t: 'seek', pos }, { pos });
  };
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else box.current?.requestFullscreen?.();
  };
  const unblock = () => {
    setBlocked(false);
    yt.current?.unMute();
    yt.current?.playVideo();
  };
  const toggleMute = () => {
    if (vol === 0) {
      setVol(50);
      setMuted(false);
    } else setMuted((m) => !m);
  };
  const resync = () => {
    if (stalled || error === 5 || error === -1) return restart();
    seekTarget.current = null;
    forceSeek.current = true;
    sync();
  };

  const closeSettings = () => {
    setSettingsItem(null);
    requestAnimationFrame(() => bar.current?.querySelector<HTMLButtonElement>('.pl-qbtn')?.focus({ preventScroll: true }));
  };

  // горячие клавиши, когда фокус не в поле ввода
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const { tagName: tag, type } = e.target as HTMLInputElement;
    // после щелчка по громкости или перемотке фокус остаётся на ползунке: ему нужны только стрелки
    const typing = tag === 'INPUT' && (type !== 'range' || e.key.startsWith('Arrow'));
    if (document.querySelector('dialog:modal') || typing || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (native && e.key === 'Escape') return closeSettings();
    // пробел на кнопке или ссылке нажимает её саму — иначе вышло бы два действия сразу
    if (e.key === ' ' && (tag === 'BUTTON' || tag === 'A')) return;
    const key = e.key.toLowerCase(); // Caps Lock
    if (key === ' ' || key === 'k' || key === 'л') toggle();
    else if (key === 'c' || key === 'с') setCc((v) => !v);
    else if (e.key === 'ArrowLeft') seekTo(localPos() - 5);
    else if (e.key === 'ArrowRight') seekTo(localPos() + 5);
    else if (key === 'f' || key === 'а') toggleFull();
    else if (key === 'm' || key === 'ь') toggleMute();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // одиночный клик по видео — пауза, двойной — весь экран. Клик ждёт 250 мс, чтобы двойной не ставил паузу дважды
  const clickTimer = useRef(0);
  const shieldClick = () => {
    clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(toggle, 250);
  };
  const shieldDouble = () => {
    clearTimeout(clickTimer.current);
    toggleFull();
  };
  useEffect(() => () => clearTimeout(clickTimer.current), []);

  const ytHref = player.videoId ? `https://www.youtube.com/watch?v=${player.videoId}${player.live ? '' : '&t=' + Math.floor(cur) + 's'}` : undefined;
  const shown = scrub ?? cur;
  const commitScrub = () => {
    const v = scrubRef.current;
    scrubRef.current = null;
    setScrub(null);
    setDragging(false);
    if (v !== null) seekTo(v);
  };
  const commitRef = useRef(commitScrub);
  commitRef.current = commitScrub;
  useEffect(() => {
    if (!dragging) return;
    const up = () => commitRef.current();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [dragging]);
  const pct = dur ? Math.min(100, Math.max(0, (shown / dur) * 100)) : 0;
  const has = !!player.videoId;
  // При первом запуске небо проявляется поверх заставки, без вспышки обложки YouTube.
  const [standby, setStandby] = useState(!has);
  const skipReveal = !player.playing || blocked || error !== null;
  useEffect(() => {
    if (!has) return setStandby(true);
    if (!standby) return;
    if (skipReveal || matchMedia('(prefers-reduced-motion: reduce)').matches) return setStandby(false);
    const timer = window.setTimeout(() => setStandby(false), 440);
    return () => clearTimeout(timer);
  }, [has, standby, skipReveal]);
  const poster = !ready || ytState === S.CUED || ytState === S.UNSTARTED || ytState === S.ENDED;

  return (
    <>
    {player.videoId && !full && !error && (
      <AmbientLight key={player.videoId} id={player.videoId}
        storyboard={player.live ? null : info?.storyboard ?? null}
        time={cur} duration={dur} playing={player.playing && !blocked && !poster} />
    )}
    <div className={full ? 'pl is-full' : 'pl'} ref={box}>
      <div className="pl-screen">
        {native && <QualityHint />}
        <div className="pl-yt" ref={host} inert={!native} />
        {/* вместо заставки YouTube с красной кнопкой и концовки с рекомендациями — своя обложка */}
        {has && poster && error === null && (
          <div className="pl-poster">
            <Poster id={player.videoId!} />
            {player.playing && (
              <span className="pl-poster-tag px px-raised">
                <Icon name="tv" size={14} />
                Загружаем…
              </span>
            )}
          </div>
        )}
        {/* пауза: картинка (или обложка) темнеет, поверх — крупная пиксельная надпись и время */}
        {has && !player.playing && error === null && (
          <div className="pl-paused" aria-hidden="true">
            <b>
              пауза<i className="caret" />
            </b>
            <span>{fmtTime(cur)}</span>
          </div>
        )}
        {/* перехватываем клики по видео: управление только через наши кнопки */}
        <div className="pl-shield" onClick={shieldClick} onDoubleClick={shieldDouble} />
        {(!has || (standby && !skipReveal)) && (
          <div inert={has}>
            <EmptyPlayer canControl={canControl} invite={invite} copied={copied} />
          </div>
        )}
        {has && (error !== null || stalled) && (
          <div className="pl-msg">
            <b>{error === null ? 'YouTube долго загружает видео' : YT_ERRORS[error] ?? `Ошибка плеера (${error})`}</b>
            {(error === null || error === 5 || error === -1) && (
              <button className="btn btn-sm" onClick={restart}>
                <Icon name="sync" /> Повторить у меня
              </button>
            )}
            {error !== null && canControl && (
              <button className="btn btn-ghost btn-sm" onClick={() => send({ t: 'skip', item: player.item })}>
                <Icon name="skip" /> Пропустить
              </button>
            )}
          </div>
        )}
        {has && blocked && error === null && !stalled && (
          <button className="pl-unblock px px-raised hov" onClick={unblock}>
            <Icon name="mute" size={18} /> Браузер выключил звук — нажми, чтобы включить
          </button>
        )}
        {has && waiting && !stalled && !error && <div className="pl-wait" aria-label="Загрузка" />}
        {has && <VideoReveal key={player.item} ready={playingItem === player.item} skip={skipReveal || native} />}
      </div>

      <div className="pl-bar" ref={bar}>
        {native && <QualityPanel actual={actual} close={closeSettings} />}
        {player.live ? (
          <div className="pl-live">
            <b>LIVE</b>
            <span title="Примерная задержка трансляции YouTube">
              {delay !== null ? '≈ ' + delay + ' с' : '—'}
            </span>
            <i aria-hidden="true" />
            <button onClick={returnLive} disabled={!canControl && !player.playing}
              title={canControl ? 'Для всей комнаты' : 'Синхронизироваться с комнатой'}>
              <Icon name="sync" size={14} /> Вернуться в эфир
            </button>
          </div>
        ) : <div
          className="pl-seek"
          ref={seekEl}
          style={{ '--p': `${pct}%`, '--buf': `${buf * 100}%` } as React.CSSProperties}
          onPointerMove={(e) => setHoverX(e.clientX - e.currentTarget.getBoundingClientRect().left)}
          onPointerLeave={() => setHoverX(null)}
        >
          {has && dur > 0 && info?.sponsor?.map(([a, b]) => <i key={a} className="pl-sb" style={{ left: `${(a / dur) * 100}%`, width: `${((Math.min(b, dur) - a) / dur) * 100}%` }} />)}
          {has && dur > 0 && info?.chapters.map((c) => c.t > 0 && c.t < dur && <i key={c.t} className="pl-chap" style={{ left: `${(c.t / dur) * 100}%` }} />)}
          {has && dur > 0 && (hoverX !== null || dragging) && (
            <SeekPreview width={seekEl.current?.clientWidth ?? 0} x={hoverX} t={dragging ? scrub : null} dur={dur} info={info} />
          )}
          <input
            type="range"
            min={0}
            max={dur || 1}
            step={0.1}
            value={Math.min(shown, dur || 1)}
            disabled={!has || !canControl}
            aria-label="Перемотка"
            aria-valuetext={fmtTime(shown)}
            onPointerDown={() => setDragging(true)}
            // change может прийти после pointerup и заново записать уже отправленную позицию.
            onInput={(e) => {
              scrubRef.current = e.currentTarget.valueAsNumber;
              setScrub(scrubRef.current);
            }}
            onKeyUp={() => scrubRef.current !== null && commitScrub()}
            onBlur={() => {
              if (!dragging) {
                scrubRef.current = null;
                setScrub(null);
              }
            }}
          />
        </div>}
        <div className="pl-row">
          <button
            className="pl-btn pl-play"
            onClick={toggle}
            disabled={!has}
            aria-label={player.playing ? 'Пауза' : 'Играть'}
            title={canControl ? (player.playing ? 'Пауза (Пробел)' : 'Играть (Пробел)') : 'Нет прав'}
          >
            <Icon key={String(player.playing)} name={player.playing ? 'pause' : 'play'} size={20} />
          </button>
          <div className="pl-vol">
            <button className="pl-btn" onClick={toggleMute} aria-label={muted || vol === 0 ? 'Включить звук' : 'Выключить звук'} title={muted || vol === 0 ? "Включить звук (M)" : "Выключить звук (M)"}>
              <Icon name={muted || vol === 0 ? 'mute' : 'vol'} size={18} />
            </button>
            <input type="range" min={0} max={100} value={muted ? 0 : vol} aria-label="Громкость" aria-valuetext={(muted ? 0 : vol) + "%"} onChange={(e) => (setVol(Number(e.target.value)), setMuted(false))} style={{ '--p': `${muted ? 0 : vol}%` } as React.CSSProperties} />
          </div>
          {!player.live && <span className="pl-time">
            {fmtTime(shown)}<span className="pl-total"> <i>/</i> {fmtTime(dur)}</span>
          </span>}
          <span className="pl-gap" />
          <button
            className={cc ? 'pl-btn pl-cc is-on' : 'pl-btn pl-cc'}
            onClick={() => setCc((v) => !v)}
            disabled={!has}
            aria-pressed={cc}
            aria-label={cc ? 'Выключить субтитры' : 'Включить субтитры'}
            title="Субтитры (C)"
          >
            <span>CC</span>
          </button>
          {ytHref ? (
            <a className="pl-btn pl-ytl" href={ytHref} target="_blank" rel="noreferrer" title="Открыть на YouTube" aria-label="Открыть на YouTube">
              <Icon name="yt" size={18} />
            </a>
          ) : (
            <button className="pl-btn pl-ytl" disabled aria-label="Открыть на YouTube">
              <Icon name="yt" size={18} />
            </button>
          )}
          <QualityButton actual={actual} disabled={!has || !ready || error !== null} open={() => setSettingsItem(player.item)} />
          {!player.live && (
            <button className="pl-btn pl-sync" onClick={resync} disabled={!has} title="Догнать остальных" aria-label="Синхронизировать">
              <Icon name="sync" size={18} />
            </button>
          )}
          <button
            className="pl-btn pl-full"
            onClick={toggleFull}
            aria-label={full ? 'Выйти из полноэкранного режима' : 'Во весь экран'}
            title={full ? 'Свернуть (F)' : 'Во весь экран (F)'}
          >
            <Icon name={full ? 'shrink' : 'full'} size={18} />
          </button>
        </div>
      </div>
    </div>
    </>
  );
}

/** Карточка над дорожкой: кадр из раскадровки YouTube, время и глава. */
function SeekPreview({ width, x, t, dur, info }: { width: number; x: number | null; t: number | null; dur: number; info: VideoInfo | null }) {
  if (!width) return null;
  // при перетаскивании показываем точку, куда тянут, иначе — под мышью
  const at = t ?? Math.max(0, Math.min(1, (x ?? 0) / width)) * dur;
  const sb = info?.storyboard;
  const W = sb ? 192 : 0;
  const card = Math.max(W, 96);
  const left = Math.max(0, Math.min(width - card, (at / dur) * width - card / 2));
  const chapter = info?.chapters.filter((c) => c.t <= at).pop()?.title;
  const f = sb && storyFrame(sb, at, dur);
  const k = sb ? W / sb.w : 1;
  return (
    <div className="pl-pv" style={{ left, width: card }} aria-hidden="true">
      {sb && f && (
        <div
          className="pl-pv-shot"
          style={{
            width: W,
            height: Math.round(sb.h * k),
            backgroundImage: `url("${f.url}")`,
            backgroundSize: `${sb.cols * sb.w * k}px auto`,
            backgroundPosition: `-${f.x * k}px -${f.y * k}px`,
          }}
        />
      )}
      <div className="pl-pv-cap">
        <b>{fmtTime(at)}</b>
        {chapter && <span>{chapter}</span>}
      </div>
    </div>
  );
}

/** Обложка видео: maxres, а если её нет (YouTube отдаёт заглушку 120×90) — hq */
function Poster({ id }: { id: string }) {
  const [hq, setHq] = useState(false);
  useEffect(() => setHq(false), [id]);
  return (
    <img
      src={`https://i.ytimg.com/vi/${id}/${hq ? 'hqdefault' : 'maxresdefault'}.jpg`}
      alt=""
      onLoad={(e) => !hq && e.currentTarget.naturalWidth <= 120 && setHq(true)}
      onError={() => setHq(true)}
    />
  );
}
