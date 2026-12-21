import { useEffect, useRef } from 'react';

/* Прыжок между чатом и очередью: звёзды вытягиваются в лучи, мимо пролетает планета. В очередь — вперёд, в чат —
   задом наперёд. Содержимое вкладок приближается и отдаляется в feed.css, здесь только космос поверх него.
   Холст в точках 2×2; рисуем, только пока длится прыжок. */
const MS = 780;
const PX = 2;
const TINTS = ['#fff6e2', '#d9c8ff', '#b394ff', '#8fe8ff', '#ff9ccf'];

interface Star {
  a: number; // угол от точки схода
  r: number; // расстояние в начале, доля радиуса
  v: number; // во сколько раз улетает дальше
  c: string;
}

const BALL = 26; // радиус нарисованной планеты
/** Планета: шар в полоску, свет слева сверху, дальняя половина кольца — за шаром. Рисуется один раз, в полёте растягивается. */
function planet(ringed: boolean) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = BALL * 4 + 4;
  const g = cv.getContext('2d')!;
  const cx = BALL * 2 + 2;
  const cy = cx;
  const r = BALL;
  const bands = ringed ? ['#ffe7bd', '#f2b977', '#d98a5c', '#9a5a78'] : ['#dff3ff', '#a9c6ff', '#7a8fe6', '#4a4a9c'];
  const ring = (front: boolean) => {
    if (!ringed) return;
    for (const [k, c] of [[1.5, '#c9a8ff'], [1.72, '#fff0cf'], [1.95, '#9a78e0']] as const) {
      g.fillStyle = c;
      const steps = Math.ceil(r * k * 3);
      for (let i = 0; i <= steps; i++) {
        const n = (i / steps) * Math.PI + (front ? 0 : Math.PI);
        const x = Math.cos(n) * r * k;
        g.fillRect(Math.round(cx + x), Math.round(cy + Math.sin(n) * r * k * 0.26 - x * 0.3), 2, 2);
      }
    }
  };
  ring(false);
  for (let y = -Math.round(r); y <= r; y++) {
    const half = Math.sqrt(r * r - y * y);
    for (let x = -Math.round(half); x <= half; x++) {
      const dark = 0.5 + (x + y) / (r * 2.9) + Math.sin(y * (9 / r) + x * (1.2 / r)) * 0.13;
      g.fillStyle = bands[Math.max(0, Math.min(3, Math.floor(dark * 4)))];
      g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
    }
  }
  ring(true);
  return cv;
}

export function Warp({ tab }: { tab: 'chat' | 'queue' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useRef(tab);
  // идущий прыжок: передумал на полпути — те же звёзды летят обратно с того же места
  const flight = useRef<{ t: number; stars: Star[]; ball: HTMLCanvasElement; side: number } | null>(null);

  useEffect(() => {
    if (shown.current === tab) return;
    shown.current = tab;
    const cv = ref.current!;
    const feed = cv.closest<HTMLElement>('.feed')!;
    const ahead = tab === 'queue';
    const g = cv.getContext('2d')!;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      g.clearRect(0, 0, cv.width, cv.height);
      flight.current = null;
      delete feed.dataset.warp;
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return stop();
    const back = flight.current;
    if (!back) {
      cv.width = Math.ceil(cv.clientWidth / PX);
      cv.height = Math.ceil(cv.clientHeight / PX);
    }
    const w = cv.width;
    const h = cv.height;
    const cx = w / 2;
    const cy = h * 0.46;
    const far = Math.hypot(w, h) / 2;
    const stars: Star[] = back?.stars ?? Array.from({ length: Math.round(90 + (w * h) / 420) }, () => ({
      a: Math.random() * Math.PI * 2,
      r: 0.03 + Math.random() ** 1.5 * 0.75,
      v: 1.5 + Math.random() * 3.5,
      c: TINTS[(Math.random() ** 1.6 * TINTS.length) | 0],
    }));
    const side = back?.side ?? (Math.random() < 0.5 ? -1 : 1);
    const ball = back?.ball ?? planet(ahead);
    const now = (flight.current = { t: back ? 1 - back.t : 0, stars, ball, side });
    g.imageSmoothingEnabled = false;
    const start = performance.now() - now.t * MS;
    feed.dataset.warp = tab;

    const draw = (time: number) => {
      const t = (now.t = Math.min(1, Math.max(0, (time - start) / MS)));
      if (t >= 1) return stop();
      frame = requestAnimationFrame(draw);
      const k = ahead ? t : 1 - t; // обратный прыжок — та же плёнка назад
      const ease = k * k * (3 - 2 * k);
      const rush = Math.sin(Math.PI * t) ** 1.4; // быстрее всего посередине
      g.clearRect(0, 0, w, h);
      // тёмный космос прячет миг, когда одно содержимое сменяет другое
      g.globalAlpha = Math.min(1, rush * 1.25) * 0.86;
      g.fillStyle = '#0b0718';
      g.fillRect(0, 0, w, h);
      // туннель света из точки схода
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, far * (0.35 + rush * 0.75));
      glow.addColorStop(0, '#f6e9ff');
      glow.addColorStop(0.07, '#c69bff');
      glow.addColorStop(0.34, '#6a35d077');
      glow.addColorStop(0.7, '#2a4fd022');
      glow.addColorStop(1, '#2a4fd000');
      g.globalAlpha = rush * 0.72;
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);

      for (const s of stars) {
        const r = s.r * far * (1 + s.v * ease * ease);
        const tail = Math.max(1, rush * (6 + r * 0.42));
        const near = Math.max(1, r - tail);
        const dx = Math.cos(s.a);
        const dy = Math.sin(s.a);
        g.fillStyle = s.c;
        // хвост к точке схода тоньше и бледнее
        const steps = Math.min(24, Math.ceil((r - near) / 1.6)) || 1;
        for (let i = 0; i <= steps; i++) {
          const at = near + ((r - near) * i) / steps;
          g.globalAlpha = Math.min(1, rush * 1.5) * (0.12 + 0.88 * (i / steps) ** 2);
          const dot = r > far * 0.75 && i > steps * 0.6 ? 2 : 1;
          g.fillRect(Math.round(cx + dx * at), Math.round(cy + dy * at), dot, dot);
        }
      }

      // планета вырастает из точки схода и уходит за край; назад — наоборот
      const fly = Math.min(1, k * 1.12) ** 3;
      g.globalAlpha = Math.min(1, rush * 3);
      const size = ((1.5 + fly * w * 0.34) / BALL) * ball.width;
      g.drawImage(ball, cx + side * fly * w * 0.92 - size / 2, cy - fly * h * 0.26 - size / 2, size, size);
      g.globalAlpha = 1;
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [tab]);

  return <canvas ref={ref} className="feed-warp" aria-hidden="true" />;
}
