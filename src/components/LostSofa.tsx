import { useEffect, useRef } from 'react';

const W = 140, H = 96;

/** Диван, улетевший в космос: кот в гермошлеме, вокруг плавают попкорн, стакан и пульт. Для страниц-тупиков. */
export function LostSofa() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cx = 70, cy = 54;
    const box = (x: number, y: number, w: number, h: number, c: string) => {
      g.fillStyle = c;
      g.fillRect(cx + Math.round(x), cy + Math.round(y), w, h);
    };

    const things = (t: number, front: boolean) => {
      for (let i = 0; i < 9; i++) {
        const a = t * 0.22 + i * 0.698;
        if (Math.sin(a) > 0 !== front) continue;
        const x = Math.cos(a) * (56 + (i % 3) * 5), y = Math.sin(a) * 15 - 2 + Math.sin(t + i * 2) * 5 + (i % 4) * 4 - 8;
        if (i === 2) {
          // пульт
          box(x - 2, y - 5, 5, 11, '#3a2d63');
          box(x - 1, y - 4, 1, 1, '#ff7d94');
          for (let k = 0; k < 6; k++) box(x - 1 + (k % 2) * 2, y - 2 + (k >> 1) * 2, 1, 1, '#b9a4ee');
        } else if (i === 6) {
          // стакан попкорна
          for (let k = 0; k < 9; k++) box(x - 4 + (k >> 2), y - 1 + k, 9 - (k >> 2) * 2, 1, '#fff1e2');
          for (let k = 0; k < 3; k++) box(x - 3 + k * 3, y - 1, 1, 9, '#f0607c');
          for (let k = 0; k < 5; k++) box(x - 4 + k * 2, y - 3 - (k % 2), 2, 2, k % 2 ? '#ffe7a3' : '#fff6dc');
        } else {
          box(x, y, 3, 2, '#fff3cf');
          box(x + 1, y - 1, 2, 2, '#ffe08e');
        }
      }
    };

    const paint = (t: number) => {
      g.clearRect(0, 0, W, H);
      const halo = g.createRadialGradient(cx, cy, 6, cx, cy, 48);
      halo.addColorStop(0, '#8a5cff66');
      halo.addColorStop(1, '#8a5cff00');
      g.fillStyle = halo;
      g.fillRect(0, 0, W, H);
      things(t, false);

      // диван
      box(-33, -15, 66, 24, '#5b3fa6');
      box(-31, -16, 62, 1, '#c9b0ff');
      box(-33, -15, 66, 1, '#9b7ce6');
      box(-30, -11, 29, 18, '#6c4dc0');
      box(1, -11, 29, 18, '#6c4dc0');
      box(-30, -11, 29, 1, '#a68aee');
      box(1, -11, 29, 1, '#a68aee');
      box(-32, 7, 64, 9, '#8a69e0');
      box(-32, 7, 64, 1, '#cdb8ff');
      box(-1, 8, 1, 8, '#5f43ab');
      box(-34, 16, 68, 7, '#43307f');
      box(-34, 16, 68, 1, '#2f2060');
      for (const x of [-43, 32]) {
        box(x, -2, 11, 25, '#7556ca');
        box(x + 1, -3, 9, 1, '#d5c3ff');
        box(x, -2, 11, 2, '#a487ee');
        box(x + 2, 3, 7, 1, '#5f43ab');
        box(x + 3, 23, 4, 3, '#c08f3f');
      }

      // кот: хвост, тело, голова, шлем
      for (let i = 0; i < 15; i++) box(7 + i, 6 - Math.sin((i / 15) * 2.6) * 7 + Math.sin(t * 1.6) * (i / 6), 2, 2, '#1a1330');
      box(-9, -6, 17, 14, '#1f1739');
      box(-8, -7, 15, 1, '#1f1739');
      box(-4, -4, 7, 10, '#e9ddff');
      box(-8, 6, 5, 3, '#e9ddff');
      box(2, 6, 5, 3, '#e9ddff');
      box(-10, -21, 19, 13, '#1f1739');
      box(-9, -22, 17, 1, '#1f1739');
      box(-10, -26, 5, 5, '#1f1739');
      box(4, -26, 5, 5, '#1f1739');
      box(-9, -24, 2, 3, '#f3a3d0');
      box(6, -24, 2, 3, '#f3a3d0');
      const blink = Math.floor(t * 3) % 14 === 0;
      const look = Math.round(Math.sin(t * 0.6));
      for (const x of [-7, 2]) {
        box(x, blink ? -16 : -18, 4, blink ? 1 : 4, '#ffd779');
        if (!blink) box(x + 1 + look, -18, 2, 4, '#1b0f2b');
      }
      box(-2, -13, 3, 1, '#f3a3d0');
      box(-1, -12, 1, 1, '#f3a3d0');
      for (let a = 0; a < 96; a++) {
        const n = (a / 96) * Math.PI * 2;
        box(Math.cos(n) * 16 - 1, Math.sin(n) * 15 - 17, 1, 1, a > 58 && a < 78 ? '#ffffff' : '#bfe6ff');
      }
      g.globalAlpha = 0.1;
      for (let y = -14; y <= 14; y++) box(-1 - Math.sqrt(1 - (y / 15) ** 2) * 15, y - 17, Math.round(Math.sqrt(1 - (y / 15) ** 2) * 30), 1, '#a8e2ff');
      g.globalAlpha = 1;
      box(-10, -26, 1, 5, '#ffffff');
      box(-9, -28, 3, 1, '#ffffff');
      box(-9, -5, 17, 2, '#cfc4ee');

      things(t, true);
    };

    if (still) return paint(1);
    let raf = 0, last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 70) return;
      last = now;
      paint(now / 1000);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="lost-sofa" width={W} height={H} aria-hidden="true" />;
}
