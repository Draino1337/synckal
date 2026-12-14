import { useEffect, useRef, useState } from 'react';
import { clientId } from '../lib/util.ts';

export type Presence = { online: number; active: number };

function roomLabel(n: number) {
  if (n % 100 >= 11 && n % 100 <= 14) return 'комнат';
  if (n % 10 === 1) return 'комната';
  return n % 10 >= 2 && n % 10 <= 4 ? 'комнаты' : 'комнат';
}

function Moon() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const draw = () => {
      // Средний лунный месяц от новолуния 6 января 2000 (UTC).
      const age = (Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000 / 29.530589;
      const phase = age - Math.floor(age);
      const stages = ['Новолуние', 'Растущий серп', 'Первая четверть', 'Растущая Луна',
        'Полнолуние', 'Убывающая Луна', 'Последняя четверть', 'Убывающий серп'];
      cv.title = stages[Math.round(phase * 8) % 8];
      cv.setAttribute('aria-label', cv.title);
      const a = phase * Math.PI * 2;
      for (let y = -7; y <= 7; y++) {
        for (let x = -7; x <= 7; x++) {
          const z = Math.sqrt(55 - x * x - y * y);
          if (isNaN(z)) continue;
          const lit = x * Math.sin(a) - z * Math.cos(a) > 0;
          const crater = (x - 3) ** 2 + (y + 2) ** 2 <= 2 || (x + 4) ** 2 + y ** 2 < 4 || (x - 1) ** 2 + (y - 4) ** 2 < 3;
          ctx.fillStyle = lit ? (crater || z < 3 ? '#b8a7ed' : y < 1 ? '#fff2d6' : '#e4d9ff')
            : z < 3 ? '#736498' : crater ? '#302847' : '#453862';
          ctx.fillRect(x + 7, y + 7, 1, 1);
        }
      }
    };
    draw();
    const id = setInterval(draw, 3600000);
    return () => clearInterval(id);
  }, []);
  return <canvas ref={ref} width="15" height="15" className="hdr-moon" role="img" />;
}

export function HeaderStatus({ home, inRoom, lobby }: { home: boolean; inRoom: boolean; lobby: Presence | null }) {
  const [stats, setStats] = useState<Presence | null>(null);
  useEffect(() => {
    // На главной сводка уже приходит вместе со списком комнат.
    if (home) return;
    let dead = false;
    let busy = false;
    const load = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch('/api/presence', { headers: { 'X-Client-Id': clientId() }, signal: AbortSignal.timeout(8000) });
        const data = res.ok ? await res.json() : null;
        if (!dead) setStats(data);
      } catch {
        if (!dead) setStats(null);
      } finally {
        busy = false;
      }
    };
    load();
    const id = setInterval(load, 5000);
    document.addEventListener('visibilitychange', load);
    return () => {
      dead = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', load);
    };
  }, [home, inRoom]);

  const data = home ? lobby : stats;
  const online = data?.online ?? '–';
  const rooms = data?.active ?? '–';
  const label = online + ' онлайн · ' + rooms + ' ' + roomLabel(data?.active ?? 0);
  return (
    <>
      <div className="hdr-count" title={label}>
        <i className={data ? 'connected' : ''} />
        <span>{online}<span className="hdr-online"> онлайн</span></span>
        <span className="hdr-rooms">{rooms} {roomLabel(data?.active ?? 0)}</span>
      </div>
      <Moon />
    </>
  );
}
