import { memo, useEffect, useRef } from 'react';
import { paintNebula } from './nebula.ts';

// Сцена перерисовывается только при изменении размеров панели. Движутся только отдельные световые слои в CSS.
function paintSky(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  paintNebula(canvas);
  const { width: w, height: h } = canvas;
  let seed = 781;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const horizon = Math.floor(h * 0.8);
  const moon = Math.floor(w * 0.63);
  const haze = ctx.createLinearGradient(0, 0, 0, horizon);
  haze.addColorStop(0, '#090817bb');
  haze.addColorStop(0.55, '#16112a55');
  haze.addColorStop(0.8, '#57309577');
  haze.addColorStop(1, '#ee99d9');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, horizon);
  for (let i = 0; i < 350; i++) {
    ctx.fillStyle = 'rgba(231,221,255,' + (0.12 + random() * 0.65) + ')';
    ctx.fillRect(Math.floor(random() * w), Math.floor(random() * horizon), 1, 1);
  }
  const y = horizon - 27;
  const glow = ctx.createRadialGradient(moon, y, 5, moon, y, 47);
  glow.addColorStop(0, '#ffd6fb9c');
  glow.addColorStop(1, '#ffa9f000');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, horizon);
  ctx.fillStyle = '#fff0e5';
  for (let i = -9; i <= 9; i++) {
    const span = Math.round(Math.sqrt(88 - i * i));
    ctx.fillRect(moon - span, y + i, span * 2, 1);
  }
  const lake = ctx.createLinearGradient(0, horizon, 0, h);
  lake.addColorStop(0, '#b986da');
  lake.addColorStop(0.38, '#503e9a');
  lake.addColorStop(1, '#120f27');
  ctx.fillStyle = lake;
  ctx.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < 450; i++) {
    const x = Math.floor(random() * w);
    const row = Math.floor(random() * (h - horizon));
    ctx.fillStyle = Math.abs(x - moon) < 8 + row / 4 ? '#ffe1fd88' : '#2115534d';
    ctx.fillRect(x, horizon + row, 2 + Math.floor(random() * 10), 1);
  }

  // Несколько горных цепей и тёмный еловый берег по краям.
  for (const [layer, color] of ['#7652ad', '#4a3586', '#2a235d', '#141332', '#0c0b20'].entries()) {
    ctx.fillStyle = color;
    let roughness = 0;
    for (let x = 0; x < w; x++) {
      roughness = roughness * 0.94 + random() * 2 - 1;
      const edge = Math.abs(x / w - 0.54) * 2;
      const ridge = Math.sin(x / 16 + layer * 5) * 6 + Math.sin(x / 5 + layer) * 2;
      const height = 10 - layer * 9 + edge ** 2 * (32 + layer * 5) + ridge + roughness;
      if (height <= 0) continue;
      const base = horizon + layer * 3 + Math.floor(edge * layer * 3);
      const top = Math.floor(base - height);
      ctx.fillRect(x, top, 1, base - top);
      if (layer >= 3 && random() < 0.16) {
        const size = Math.floor(5 + random() * edge * (layer === 4 ? 29 : 13));
        for (let j = 0; j < size; j++) {
          const branch = Math.floor(j * (0.09 + (j % 5) * 0.02));
          ctx.fillRect(x - branch, top - size + j + 2, branch * 2 + 1, 1);
        }
      }
    }
  }
}

export const FeedSky = memo(function FeedSky() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (!contentRect.width || !contentRect.height) return;
      const scale = Math.min(0.65, 420 / Math.max(contentRect.width, contentRect.height));
      canvas.width = Math.round(contentRect.width * scale);
      canvas.height = Math.round(contentRect.height * scale);
      paintSky(canvas);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="feed-sky" aria-hidden="true">
      <canvas ref={ref} width="240" height="390" />
      <i className="feed-aurora" />
      <i className="feed-comet" />
      {[
        [12, 28],
        [79, 19],
        [91, 59],
        [39, 34],
        [22, 65],
        [68, 39],
        [56, 16],
      ].map(([left, top], i) => (
        <i key={i} className="feed-star" style={{ left: left + '%', top: top + '%', animationDelay: -i * 0.85 + 's' }} />
      ))}
    </div>
  );
});
