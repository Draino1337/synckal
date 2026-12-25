import { useEffect, useRef } from 'react';

/* Нижний край главной: ночная долина и кинотеатр под открытым небом. Перед экраном — диван, на нём двое и кот.
   В долине по домику с горящим окном на каждую открытую комнату. Экран переключается нажатием.

   Рисуем в крупных пикселях. Горы и лес — один раз на отдельный холст, в кадре меняются только экран,
   свет от него, окна и светлячки: 10 кадров в секунду и только пока сцена видна. */

const H = 132; // высота сцены в её пикселях
const SW = 84, SH = 46; // экран
const FILM = 9000; // мс на один «фильм»
const NOISE = 420;
const MAX_HOUSES = 16;

const rng = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type Ctx = CanvasRenderingContext2D;

/** Гребень горы: высоты от нижнего края через равные отрезки, поверх — ёлки. */
function ridge(g: Ctx, w: number, color: string, points: number[], trees: number, seed: number) {
  const random = rng(seed);
  const tops: number[] = [];
  let noise = 0;
  g.fillStyle = color;
  for (let x = 0; x < w; x++) {
    const f = (x / w) * (points.length - 1);
    const i = Math.floor(f);
    const k = (f - i) ** 2 * (3 - 2 * (f - i));
    noise = noise * 0.82 + (random() - 0.5) * 1.6;
    const y = Math.round(H - (points[i] + (points[i + 1] - points[i]) * k + noise));
    tops.push(y);
    g.fillRect(x, y, 1, H - y);
    // в середине — поляна, к краям лес выше и гуще
    const side = Math.min(1, Math.max(0, (Math.abs(x - w / 2) - 58) / 90));
    if (!trees || random() > 0.34 * side) continue;
    const size = Math.round(trees * (0.4 + random() * 0.6) * (0.45 + 0.55 * side));
    for (let j = 0; j < size; j++) {
      const tier = (j % Math.ceil(size / 4)) / Math.ceil(size / 4);
      const dx = Math.floor(j * (0.1 + tier * 0.15));
      g.fillRect(x - dx, y - size + j + 1, 2 * dx + 1, 1);
    }
  }
  return tops;
}

/** Три «фильма». Каждый рисует кадр в прямоугольник экрана. */
const films: { light: string; draw: (g: Ctx, t: number) => void }[] = [
  {
    light: '150, 116, 255',
    draw(g, t) {
      g.fillStyle = '#140c33';
      g.fillRect(0, 0, SW, SH);
      const random = rng(91);
      for (let i = 0; i < 44; i++) {
        const x = (random() * SW - t * (1 + 3 * random()) + SW * 50) % SW;
        g.fillStyle = i % 5 ? '#8f7fd0' : '#fff3dc';
        g.fillRect(Math.floor(x), Math.floor(random() * SH), 1, 1);
      }
      const cx = 44, cy = 23, r = 12;
      const ring = (front: boolean) => {
        for (let a = 0; a < 130; a++) {
          const n = (a / 130) * Math.PI + (front ? 0 : Math.PI);
          for (const k of [18, 21, 24]) {
            const x = Math.cos(n) * k, y = Math.sin(n) * k * 0.24;
            g.fillStyle = k === 21 ? '#ffe3b8' : '#c9b0ff';
            g.fillRect(Math.round(cx + x), Math.round(cy + y - x * 0.24), 1, 1);
          }
        }
      };
      ring(false);
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        if (x * x + y * y > r * r) continue;
        const band = Math.sin(y * 0.9 + Math.sin((x + t * 5) * 0.32) * 0.9);
        const lit = 0.62 - x / 32 - y / 40 + band * 0.12;
        g.fillStyle = ['#4a2c9c', '#6a42cc', '#8f62ee', '#b58dff', '#dcc3ff'][Math.max(0, Math.min(4, Math.floor(lit * 5)))];
        g.fillRect(cx + x, cy + y, 1, 1);
      }
      ring(true);
    },
  },
  {
    light: '255, 158, 92',
    draw(g, t) {
      ['#3b1d5e', '#6b2a6d', '#a83d6c', '#dd6260', '#f58f57', '#ffbe68'].forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(0, i * 5, SW, 5);
      });
      g.fillStyle = '#fff0b8';
      for (let y = -11; y <= 0; y++) {
        const dx = Math.floor(Math.sqrt(121 - y * y));
        g.fillRect(42 - dx, 29 + y, dx * 2, 1);
      }
      g.fillStyle = '#4b2560';
      g.fillRect(0, 29, SW, SH - 29);
      for (let y = 0; y < SH - 29; y++) {
        const span = 9 + y * 0.9;
        for (let i = 0; i < 5; i++) {
          const x = 42 + Math.sin(t * 1.4 + y * 1.7 + i * 2.1) * span;
          g.fillStyle = i % 2 ? '#ffcf86' : '#f08a62';
          if ((y + i) % 2 === 0) g.fillRect(Math.round(x) - 2, 29 + y, 5, 1);
        }
      }
      // чайки
      g.fillStyle = '#2d1448';
      for (let i = 0; i < 3; i++) {
        const x = Math.round((t * 5 + i * 11) % 104) - 10, y = 9 + i * 3;
        const up = Math.floor(t * 4 + i) % 2;
        g.fillRect(x, y, 1, 1);
        g.fillRect(x - 2, y - up, 2, 1);
        g.fillRect(x + 1, y - up, 2, 1);
      }
    },
  },
  {
    light: '104, 232, 208',
    draw(g, t) {
      g.fillStyle = '#081a35';
      g.fillRect(0, 0, SW, SH);
      for (let x = 0; x < SW; x++) {
        const y = 13 + Math.sin(x * 0.09 + t * 0.7) * 5 + Math.sin(x * 0.21 - t * 0.5) * 3;
        const len = 11 + Math.sin(x * 0.33 + t) * 5;
        for (let j = 0; j < len; j++) {
          g.globalAlpha = 0.9 * (1 - j / len);
          g.fillStyle = j < 4 ? '#b7ffd9' : j < 9 ? '#4fdcae' : '#4a8fe0';
          g.fillRect(x, Math.round(y - 4 + j), 1, 1);
        }
      }
      g.globalAlpha = 1;
      for (let x = 0; x < SW; x++) {
        const y = 35 + Math.round(Math.sin(x * 0.1) * 3 + Math.sin(x * 0.27 + 2) * 1.6);
        g.fillStyle = '#d8ecff';
        g.fillRect(x, y, 1, 1);
        g.fillStyle = '#4a72a8';
        g.fillRect(x, y + 1, 1, SH - y);
      }
    },
  },
];

/** Диван со спины: двое, между ними кот, хвост свисает и качается. Верхняя кромка ловит свет экрана. */
function sofa(g: Ctx, cx: number, y: number, t: number, rgb: string) {
  const box = (x: number, dy: number, w: number, h: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(cx + x, y + dy, w, h);
  };
  const rim = `rgba(${rgb}, 0.95)`, soft = `rgba(${rgb}, 0.4)`;
  const breath = Math.sin(t * 1.3) > 0.2 ? 1 : 0;
  const head = (x: number, dy: number, hair: string) => {
    box(x + 2, dy - 1, 9, 13, hair);
    box(x, dy + 2, 13, 8, hair);
    box(x + 1, dy, 11, 11, hair);
    box(x + 3, dy - 2, 7, 1, rim);
    box(x + 1, dy - 1, 2, 1, rim);
    box(x + 10, dy - 1, 2, 1, rim);
    box(x, dy + 1, 1, 3, soft);
    box(x + 12, dy + 1, 1, 3, soft);
    box(x - 4, dy + 12, 21, 6, '#3a2a66');
    box(x - 4, dy + 12, 4, 1, rim);
    box(x + 13, dy + 12, 4, 1, rim);
  };
  head(-29, -15, '#1d1334');
  head(15, -13, '#4a2350');
  // кот: уши, голова, хвост поверх спинки
  const ear = Math.floor(t * 2.2) % 11 === 0 ? 1 : 0;
  box(-8, -10 + breath, 15, 11, '#0f0b1c');
  box(-8, -14 + breath + ear, 4, 4, '#0f0b1c');
  box(3, -14 + breath, 4, 4, '#0f0b1c');
  box(-7, -15 + breath + ear, 2, 1, rim);
  box(4, -15 + breath, 2, 1, rim);
  box(-4, -11 + breath, 7, 1, rim);
  box(-8, -13 + breath + ear, 1, 6, soft);
  box(6, -13 + breath, 1, 6, soft);
  // спинка, подлокотники, ножки
  box(-36, 0, 72, 20, '#2b1f52');
  box(-34, -1, 68, 1, rim);
  box(-36, 0, 72, 2, soft);
  box(-34, 5, 33, 12, '#332561');
  box(1, 5, 33, 12, '#332561');
  box(-34, 5, 33, 1, '#46347f');
  box(1, 5, 33, 1, '#46347f');
  box(-42, 5, 8, 17, '#372868');
  box(34, 5, 8, 17, '#372868');
  box(-41, 4, 6, 1, rim);
  box(35, 4, 6, 1, rim);
  box(-36, 20, 72, 2, '#1c1438');
  box(-39, 22, 4, 3, '#120d24');
  box(35, 22, 4, 3, '#120d24');
  const swing = Math.sin(t * 1.7) * 2.2;
  for (let i = 0; i < 12; i++) {
    g.fillStyle = '#0f0b1c';
    g.fillRect(cx + 2 + Math.round(swing * (i / 12) ** 2), y + i, 2, 1);
  }
  g.fillRect(cx + 3 + Math.round(swing), y + 12, 3, 1);
}

export function DivanScene({ rooms }: { rooms: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const count = useRef(rooms);
  const next = useRef(() => {});
  const redraw = useRef(() => {});

  useEffect(() => {
    count.current = rooms;
    redraw.current();
  }, [rooms]);

  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const land = document.createElement('canvas');
    const tv = document.createElement('canvas');
    tv.width = SW;
    tv.height = SH;
    const tvg = tv.getContext('2d')!;
    let w = 0, cx = 0;
    let houses: { x: number; y: number; phase: number }[] = [];
    let flies: { x: number; y: number; phase: number }[] = [];
    let film = 0, since = performance.now(), noise = 0;
    let raf = 0, last = 0, visible = false;

    const build = () => {
      const width = Math.round(canvas.getBoundingClientRect().width);
      const scale = Math.round(canvas.clientHeight / H); // размер задаёт home.css
      if (!width || Math.ceil(width / scale) === w) return;
      w = canvas.width = land.width = Math.ceil(width / scale);
      canvas.height = land.height = H;
      cx = Math.floor(w / 2);
      const l = land.getContext('2d')!;
      const haze = l.createLinearGradient(0, 20, 0, 92);
      haze.addColorStop(0, '#6f45c800');
      haze.addColorStop(1, '#7d4fd457');
      l.fillStyle = haze;
      l.fillRect(0, 0, w, H);
      ridge(l, w, '#2c2052', [84, 70, 92, 66, 60, 74, 58, 80, 72, 96], 0, 31);
      const mid = ridge(l, w, '#21183f', [66, 78, 58, 62, 50, 48, 56, 70, 60, 80], 7, 57);
      const near = ridge(l, w, '#171030', [70, 56, 60, 46, 40, 40, 44, 58, 54, 74], 20, 77);
      ridge(l, w, '#0e0a1e', [52, 44, 34, 24, 20, 20, 26, 32, 46, 56], 36, 131);
      // домики — на дальнем склоне по сторонам от экрана, чтобы не прятались за ним
      const random = rng(613);
      houses = Array.from({ length: MAX_HOUSES }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        const x = Math.round(cx + side * (SW / 2 + 12 + random() * Math.max(10, w / 2 - SW / 2 - 24)));
        const at = Math.min(w - 1, Math.max(0, x));
        return { x, y: Math.min(mid[at] + 5, near[at] - 3), phase: random() * 7 };
      });
      flies = Array.from({ length: Math.round(w / 26) }, () => ({ x: random() * w, y: 92 + random() * 30, phase: random() * 9 }));
    };

    const paint = (now: number) => {
      const t = still ? 2 : now / 1000;
      if (!still && now - since > FILM) next.current();
      const { light, draw } = films[film];
      g.clearRect(0, 0, w, H);
      g.globalAlpha = 1;
      g.drawImage(land, 0, 0);

      for (const [i, h] of houses.entries()) {
        if (i >= count.current) break;
        g.globalAlpha = 1;
        g.fillStyle = '#0d091b';
        g.fillRect(h.x - 3, h.y - 4, 7, 6);
        g.fillRect(h.x - 2, h.y - 5, 5, 1);
        g.fillRect(h.x - 1, h.y - 6, 3, 1);
        const lit = 0.82 + 0.18 * Math.sin(t * 2.3 + h.phase);
        g.fillStyle = '#ffc765';
        g.globalAlpha = 0.1 * lit;
        for (const [rx, ry] of [[7, 1], [6, 3], [4, 5], [2, 6]]) g.fillRect(h.x - rx, h.y - 1 - ry, rx * 2 + 1, ry * 2 + 1);
        g.globalAlpha = lit;
        g.fillRect(h.x - 1, h.y - 2, 3, 2);
      }

      // экран: ореол на небе и пятно света на поляне мерцают вместе с кадром
      const flick = still ? 1 : 0.88 + 0.12 * Math.sin(t * 9) * Math.sin(t * 5.3);
      const sx = cx - SW / 2, sy = 22;
      g.globalAlpha = flick;
      for (const [x, y, rx, ry, a] of [[cx, sy + SH / 2, 118, 44, 0.5], [cx, 104, 120, 22, 0.5]]) {
        g.save();
        g.translate(x, y);
        g.scale(rx, ry);
        const glow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        glow.addColorStop(0, `rgba(${light}, ${a})`);
        glow.addColorStop(0.55, `rgba(${light}, ${a * 0.28})`);
        glow.addColorStop(1, `rgba(${light}, 0)`);
        g.fillStyle = glow;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      }
      g.globalAlpha = 1;
      g.fillStyle = '#0a0716';
      g.fillRect(sx + 8, sy + SH, 3, 32);
      g.fillRect(sx + SW - 11, sy + SH, 3, 32);
      g.fillRect(sx - 3, sy - 3, SW + 6, SH + 6);
      g.fillStyle = '#4a3a80';
      g.fillRect(sx - 3, sy - 4, SW + 6, 1);
      if (now < noise) {
        for (let y = 0; y < SH; y += 2) for (let x = 0; x < SW; x += 2) {
          tvg.fillStyle = ['#0c0918', '#4d4470', '#9d92c4', '#efeaff'][(Math.random() * 4) | 0];
          tvg.fillRect(x, y, 2, 2);
        }
      } else draw(tvg, t);
      g.drawImage(tv, sx, sy);
      // строчная развёртка и блик
      g.fillStyle = '#05031030';
      for (let y = 0; y < SH; y += 2) g.fillRect(sx, sy + y, SW, 1);

      sofa(g, cx, 100, t, light);

      for (const f of flies) {
        const a = Math.max(0, Math.sin(t * 0.9 + f.phase));
        if (a < 0.1) continue;
        g.globalAlpha = a;
        g.fillStyle = '#ffe39a';
        g.fillRect(Math.round(f.x + Math.sin(t * 0.5 + f.phase) * 7), Math.round(f.y + Math.cos(t * 0.7 + f.phase) * 4), 1, 1);
      }
      g.globalAlpha = 1;
    };

    next.current = () => {
      film = (film + 1) % films.length;
      since = performance.now();
      noise = still ? 0 : since + NOISE;
      if (still) paint(since);
    };
    redraw.current = () => still && visible && paint(performance.now());

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 100) return;
      last = now;
      paint(now);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (!visible) return;
      if (still) paint(performance.now());
      else raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      run();
    });
    const size = new ResizeObserver(() => {
      build();
      if (visible) paint(performance.now());
    });
    build();
    io.observe(canvas);
    size.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      size.disconnect();
    };
  }, []);

  return (
    <div className="divan">
      <canvas ref={ref} aria-hidden="true" />
      <button type="button" className="divan-screen" onClick={() => next.current()} aria-label="Переключить фильм на экране" title="Переключить фильм" />
    </div>
  );
}
