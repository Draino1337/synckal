import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { drawOrbit, type Scene } from './asciiOrbit.ts';
import '../styles/room-scene.css';

const duration = { create: 1500, join: 1300, leave: 1100, disband: 1550 };
const labels = { create: 'Создаём комнату', join: 'Входим в комнату', leave: 'Выходим из комнаты' };

export function RoomScene({ mode, id }: { mode: Scene; id?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  const end = mode === 'disband';
  const ms = duration[mode];

  useEffect(() => {
    if (end) window.scrollTo({ top: 0, behavior: 'instant' });
    const ctx = canvas.current?.getContext('2d');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    let frame = 0;
    let last = -Infinity;
    let timer: number;
    const finish = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      if (!end) setDone(true);
      else if (ctx) drawOrbit(ctx, mode, 1);
    };
    const draw = (now: number) => {
      const t = Math.max(0, (now - start) / ms);
      if (t >= 1) return finish();
      if (ctx && now - last >= 1000 / 45) {
        drawOrbit(ctx, mode, t);
        last = now;
      }
      frame = requestAnimationFrame(draw);
    };
    if (motion.matches) return finish();
    draw(start);
    // В фоновой вкладке rAF приостанавливается, переход не должен задерживать вход.
    timer = window.setTimeout(finish, ms + 50);
    motion.addEventListener('change', finish);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      motion.removeEventListener('change', finish);
    };
  }, [mode, end, ms]);

  if (done) return null;
  const art = <canvas ref={canvas} width="1280" height="600" aria-hidden="true" />;
  if (end) return art;
  return (
    <div className="room-arrival" role="status" data-mode={mode} style={{ '--scene-ms': ms + 'ms' } as CSSProperties}>
      {art}
      <strong>{labels[mode]}</strong>
      <span aria-hidden="true">{mode === 'leave' ? 'cd ~' : '/r/' + id}</span>
    </div>
  );
}
