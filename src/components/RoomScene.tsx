import { useEffect, useRef, useState } from 'react';
import '../styles/room-scene.css';

type Mode = 'create' | 'join' | 'disband';
const palette: Record<string, string> = {
  x: '#241934',
  d: '#553887',
  v: '#8962cc',
  l: '#bb94ff',
  w: '#f0dfff',
  o: '#ffa955',
  a: '#ce633f',
  c: '#fff1c3',
  p: '#ff90b8',
  r: '#e45495',
};

const sofa = [
  '    xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx    ',
  '   xwwwwwwwwwwwwwwllwwwwwwwwwwwwwwx   ',
  '  xwllllllllllllllvvlllllllllllllllx  ',
  '  xllvvvvvvvvvvvvvddvvvvvvvvvvvvvvlx  ',
  '  xlvvvvvvvvvvvvvvddvvvvvvvvvvvvvvlx  ',
  '  xlvvvvldvvvldvvvddvvvldvvvldvvvvlx  ',
  '  xlvvvvdvvvvdvvvvddvvvdvvvvdvvvvvlx  ',
  '  xlvvvvvvvvvvvvvvddvvvvvvvvvvvvvvlx  ',
  ' xxxxxxxvvvvvvvvvvddvvvvvvvvvvxxxxxxx ',
  'xwwwwwwlxddddddddddddddddddddxlwwwwwwx',
  'xllllllvxwwwwwwwwwllwwwwwwwwwxvllllllx',
  'xlvvvvvdxlllllllllvvlllllllllxdvvvvvlx',
  'xlvvvvvdxvvvvvvvvvddvvvvvvvvvxdvvvvvlx',
  'xlvvvvvdxddddddddddddddddddddxdvvvvvlx',
  'xvvvvvvdxxxxxxxxxxxxxxxxxxxxxxdvvvvvvx',
  ' xddddddvvvvvvvvvvvvvvvvvvvvvvddddddx ',
  '  xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx  ',
  '    xaax                      xaax    ',
  '    xxx                        xxx    ',
];
const cat = [
  ' x       x ',
  'xox     xox',
  'xpoxxxxxopx',
  'xooaoaoaoox',
  'xooooooooox',
  'xooxoooxoox',
  'xpoxcccxopx',
  ' xoocxcoox ',
  '  xooooox  ',
  '  xocccox  ',
  ' xccxxxccx ',
];
const heart = [' pp pp ', 'pwppppp', 'ppppppp', 'rpppppr', ' rpppr ', '  rpr  ', '   r   '];
const clamp = (n: number) => Math.max(0, Math.min(1, n));

function paint(ctx: CanvasRenderingContext2D, mode: Mode, t: number) {
  const end = mode === 'disband';
  const jump = mode === 'join' ? clamp(t / 520) : 1;
  const pixel = (x: number, y: number, color: string) => {
    ctx.fillStyle = palette[color];
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  };
  ctx.clearRect(0, 0, 120, 60);
  // У каждой точки постоянная траектория, поэтому движение не зависит от частоты кадров.
  function sprite(rows: string[], left: number, top: number) {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = row[x];
        if (color === ' ') continue;
        const seed = x * 73 + y * 137;
        const drift = mode === 'create' ? 1 - clamp((t - (seed % 190)) / 370) : end ? clamp((t - 90 - (seed % 240)) / 490) : 0;
        if (drift === 1) continue;
        const angle = seed * 2.4;
        const radius = drift ** 2 * (20 + (seed % 46));
        ctx.globalAlpha = 1 - drift ** 2;
        pixel(left + x + Math.cos(angle) * radius, top + y + Math.sin(angle) * radius - drift * 9, drift > 0.37 ? 'w' : color);
      }
    });
    ctx.globalAlpha = 1;
  }

  for (let i = 0; i < 24; i++) {
    const angle = i * 2.4;
    const distance = 25 + (i % 7) * 4 + 8 * clamp(t / 720);
    const x = 60 + Math.cos(angle) * distance;
    const y = 30 + Math.sin(angle) * distance * 0.5;
    const light = Math.sin(t / 135 + i * 17);
    ctx.globalAlpha = (0.55 + 0.45 * light) * (end ? 1 - clamp(t / 900) : 1);
    const color = i % 3 ? 'l' : 'c';
    pixel(x, y, color);
    if (light > 0.55)
      for (const d of [-1, 1]) {
        pixel(x + d, y, color);
        pixel(x, y + d, color);
      }
  }
  ctx.globalAlpha = 1;
  sprite(sofa, 41, 28);
  const bounce = Math.sin(Math.PI * jump);
  sprite(cat, 55 - 43 * (1 - jump), 28 - 18 * bounce + 5 * (1 - jump));
  const appear = clamp((t - (end ? 340 : 475)) / 190);
  ctx.globalAlpha = appear;
  heart.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== ' ') pixel(57 + x, (end ? 29 : 15) + y + 6 * (1 - appear) - Math.sin(appear * Math.PI) * 2, c);
    }),
  );
  ctx.globalAlpha = 1;
}

export function RoomScene({ mode }: { mode: Mode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  const end = mode === 'disband';
  useEffect(() => {
    if (end) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    const timer = window.setTimeout(() => setDone(true), 1000);
    return () => window.clearTimeout(timer);
  }, [end]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const start = performance.now();
    let frame: number;
    const draw = (now: number) => {
      const elapsed = now - start;
      paint(ctx, mode, elapsed);
      if (elapsed < 910) frame = requestAnimationFrame(draw);
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) paint(ctx, mode, 1000);
    else draw(start);
    return () => cancelAnimationFrame(frame);
  }, [mode]);

  if (done) return null;
  const art = <canvas ref={canvas} width="120" height="60" aria-hidden="true" />;
  if (end) return art;
  return (
    <div className="room-arrival" role="status" data-mode={mode}>
      {art}
      {mode === 'create' ? 'Собираем диван' : 'Занимаем место'}
    </div>
  );
}
