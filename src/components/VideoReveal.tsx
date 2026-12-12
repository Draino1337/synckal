import { useEffect, useRef, useState } from 'react';
import { paintNebula } from './nebula.ts';

const W = 480, H = 270;
const ease = (n: number) => {
  const x = Math.max(0, Math.min(1, n));
  return x * x * (3 - 2 * x);
};

// Переиспользуем фон между роликами, включая быстрые переходы по очереди.
let sky: HTMLCanvasElement | undefined;
function backdrop() {
  if (!sky) {
    sky = document.createElement('canvas');
    sky.width = W / 2;
    sky.height = H / 2;
    paintNebula(sky);
  }
  return sky;
}

function scene(ctx: CanvasRenderingContext2D) {
  const nebula = backdrop();
  ctx.setTransform(1, 0, 0, 1, W / 2, H / 2);
  const stars = Array.from({ length: 340 }, (_, i) => {
    const a = i * 2.4;
    return { x: Math.cos(a), y: Math.sin(a), phase: Math.random(), depth: Math.random() };
  });
  function glow(x: number, y: number, w: number, h: number, color: string) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, color);
    light.addColorStop(0.5, color + '55');
    light.addColorStop(1, color + '00');
    ctx.fillStyle = light;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  function sparkle(x: number, y: number, r: number) {
    ctx.fillStyle = '#fff8ff';
    ctx.fillRect(x - r, y, r * 2 + 1, 1);
    ctx.fillRect(x, y - r, 1, r * 2 + 1);
    if (r > 3) ctx.fillRect(x - 1, y - 1, 3, 3);
  }

  // Кометы уходят по спирали за края кадра. Хвост следует за головой с задержкой.
  function orbit(time: number, progress: number) {
    const arrive = ease((time - 0.06) / 0.42);
    const opacity = arrive * (1 - ease((progress - 0.22) / 0.55));
    for (const side of [-1, 1]) {
      const color = side === 1 ? '#70dfff' : '#ff90d9';
      for (let j = 110; j >= 0; j--) {
        const u = j / 110;
        const travel = Math.max(0, progress - u * 0.32) ** 2;
        const a = time * 3.4 + travel * 0.9 - u * 2.9;
        const radius = side * (0.65 + 0.35 * arrive + 5 * travel);
        const x = Math.round(65 * radius * Math.cos(a));
        const y = Math.round(22 * radius * Math.sin(a) - x * 0.25);
        ctx.globalAlpha = opacity * ease((time - u * 0.24) / 0.22) * (1 - u) ** 1.6;
        ctx.fillStyle = j < 10 ? '#fffcea' : color;
        ctx.fillRect(x, y, 2, j < 18 ? 2 : 1);
        if (j % 3 === 0) ctx.fillRect(x + Math.round(4 * Math.sin(j)), y + Math.round(6 * Math.cos(j)), 1, 1);
        if (!j) {
          glow(x, y, 16, 13, color);
          sparkle(x, y, 4);
        }
      }
    }
    if (progress >= 0.42) return;
    ctx.save();
    const symbol = ease((time - 0.12) / 0.36);
    ctx.globalAlpha = symbol * (1 - ease(progress / 0.42));
    const scale = 0.76 + 0.24 * symbol + 0.03 * Math.sin(time * 6) + progress ** 2;
    ctx.scale(scale, scale);
    const glass = ctx.createLinearGradient(0, -15, 0, 16);
    glass.addColorStop(0, '#ffffff');
    glass.addColorStop(0.53, '#eee3ff');
    glass.addColorStop(1, '#b196ff');
    for (let row = -7; row <= 7; row++) {
      const width = 24 - Math.abs(row) * 3;
      ctx.fillStyle = '#905aff';
      ctx.fillRect(-9, row * 2 + 2, width, 3);
      ctx.fillStyle = glass;
      ctx.fillRect(-9, row * 2, width, 3);
    }
    ctx.restore();
  }

  return (time: number, progress: number) => {
    // Сначала растворяется небо, затем ближние звёзды. Кадр видео остаётся неподвижным.
    const skyOpacity = ease(time / 0.36) * (1 - ease(progress / 0.88));
    const starOpacity = ease(time / 0.45) * (1 - ease((progress - 0.26) / 0.74));
    const zoom = 1 + 0.04 * Math.min(time, 3) + 0.46 * ease(progress);
    ctx.clearRect(-W / 2, -H / 2, W, H);
    ctx.globalAlpha = skyOpacity;
    ctx.drawImage(nebula, -W * zoom / 2, -H * zoom / 2, W * zoom, H * zoom);
    ctx.globalAlpha = 0.56 * skyOpacity;
    glow(0, 0, 128, 78, '#834bed');
    for (const star of stars) {
      const z = (star.phase + time * (0.035 + star.depth * 0.13)) % 1;
      const r = (32 + 260 * z) * (zoom + star.depth * progress ** 2);
      const x = Math.round(star.x * r), y = Math.round(star.y * r);
      if (Math.abs(x) > W / 2 || Math.abs(y) > H / 2) continue;
      ctx.globalAlpha = starOpacity * ease(z * 5) * (0.24 + 0.76 * star.depth);
      const color = star.depth > 0.85 ? '#ffceea' : '#b1caff';
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
      if (star.depth > 0.94) {
        glow(x, y, 6, 6, '#896eff');
        sparkle(x, y, Math.round(1.5 + Math.sin(time * 5 + star.phase * 50)));
      }
      if (progress > 0) {
        const trail = 0.1 * Math.sin(progress * Math.PI) ** 2 * star.depth;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x * (1 + trail), y * (1 + trail));
        ctx.stroke();
      }
    }
    ctx.globalAlpha = ease(time / 0.42) * (1 - ease(progress / 0.5));
    glow(0, 0, 38, 36, '#af82ff');
    if (progress < 0.77) orbit(time, progress);
  };
}

// Один экземпляр на элемент очереди. Обычная буферизация не запускает заставку повторно.
export function VideoReveal({ ready, skip }: { ready: boolean; skip: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(() => skip || matchMedia('(prefers-reduced-motion: reduce)').matches);
  const playing = useRef(ready);
  useEffect(() => {
    playing.current = ready;
    if (skip) setDone(true);
  }, [ready, skip]);

  useEffect(() => {
    if (done || skip) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const paint = scene(ctx);
    const start = performance.now();
    let opening = 0;
    let raf = 0;
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      // Не держим заставку над сообщениями плеера при долгом ожидании сети.
      if (!opening && ((playing.current && t >= 0.52) || t > 2.4)) opening = now;
      const p = opening ? (now - opening) / 720 : 0;
      if (p >= 1) return setDone(true);
      paint(t, p);
      raf = requestAnimationFrame(draw);
    };
    draw(start);
    return () => cancelAnimationFrame(raf);
  }, [done, skip]);

  return done || skip ? null : <canvas className="pl-reveal" ref={canvas} width={480} height={270} aria-hidden="true" />;
}
