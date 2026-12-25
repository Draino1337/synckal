import { useEffect, useRef } from 'react';
import { createSaturnRenderer } from './renderSaturn.ts';

const motionQuery = '(prefers-reduced-motion: reduce)';
// Обычный вид, сверху, почти с ребра колец и снизу.
const views = [0.37, 0.73, 0.095, -0.47];
// На предельном наклоне в кадре остаётся вся орбита крупного спутника.
const limitPitch = (n: number) => Math.max(-0.72, Math.min(n, 0.74));

export function Saturn() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = button.current!;
    const surface = canvas.current!;
    const motion = matchMedia(motionQuery);
    let view = 0;
    let visible = false;
    let frame = 0;
    let last = 0;
    let longitude = 0, pitch = views[0], target = pitch;
    let speed = 0;
    let dragged = false;
    let pointer: { id: number; x: number; y: number; time: number } | null = null;
    let render: ReturnType<typeof createSaturnRenderer>;
    let lastWidth = 0, lastHeight = 0, lastDpr = 0;
    function resize(width = lastWidth, height = lastHeight) {
      if (!width || !height || (width === lastWidth && height === lastHeight && devicePixelRatio === lastDpr)) return;
      lastWidth = width;
      lastHeight = height;
      lastDpr = devicePixelRatio;
      render = createSaturnRenderer(surface, width, height);
      refresh();
    }
    // Масштаб и поворот при появлении не должны менять разрешение холста.
    const size = new ResizeObserver(([{ contentRect }]) => resize(contentRect.width, contentRect.height));
    size.observe(surface);

    function refresh() {
      if (!visible || document.hidden || frame) return;
      frame = requestAnimationFrame(tick);
    }

    function tick(now: number) {
      frame = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      if (!motion.matches && !pointer && Math.abs(speed) < 0.05 && Math.abs(pitch - target) < .001 && dt < 1 / 31) {
        refresh();
        return;
      }
      last = now;
      if (!motion.matches) {
        longitude += (0.105 + (pointer ? 0 : speed)) * dt;
        pitch += (target - pitch) * (1 - Math.exp(-6 * dt));
        if (!pointer) speed *= Math.exp(-3.6 * dt);
        refresh();
      } else {
        pitch = target;
        speed = 0;
      }
      render?.(longitude, pitch);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    observer.observe(el);

    function changeView(event: MouseEvent) {
      if (!dragged || event.detail === 0) {
        el.dataset.explored = '';
        view = (view + 1) % views.length;
        target = views[view];
        refresh();
      }
      dragged = false;
    }
    function down(event: PointerEvent) {
      if (event.button !== 0 || pointer) return;
      el.setPointerCapture(event.pointerId);
      dragged = false;
      speed = 0;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
    }
    function move(event: PointerEvent) {
      if (pointer?.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      if (!dragged) el.dataset.explored = '';
      dragged = true;
      const scale = 5.3 / el.clientWidth;
      longitude += dx * scale;
      target = pitch = limitPitch(pitch + dy * scale * 0.48);
      speed = Math.max(-5, Math.min(5, dx * scale * 1000 / Math.max(8, event.timeStamp - pointer.time)));
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.time = event.timeStamp;
      refresh();
    }
    function up(event: PointerEvent) {
      if (pointer?.id !== event.pointerId) return;
      if (motion.matches || event.timeStamp - pointer.time > 80 || event.type !== 'pointerup') speed = 0;
      pointer = null;
      refresh();
    }
    function key(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      switch (event.key) {
        case 'ArrowLeft': longitude -= 0.24; break;
        case 'ArrowRight': longitude += 0.24; break;
        case 'ArrowUp': target = limitPitch(target - 0.12); break;
        case 'ArrowDown': target = limitPitch(target + 0.12); break;
        case 'Home': longitude = view = 0; target = views[0]; break;
        default: return;
      }
      el.dataset.explored = '';
      event.preventDefault();
      speed = 0;
      refresh();
    }

    const controller = new AbortController();
    const { signal } = controller;
    el.addEventListener('pointerdown', down, { signal });
    el.addEventListener('pointermove', move, { signal });
    el.addEventListener('pointerup', up, { signal });
    el.addEventListener('lostpointercapture', up, { signal });
    el.addEventListener('click', changeView, { signal });
    el.addEventListener('keydown', key, { signal });
    window.addEventListener('resize', () => resize(), { signal });
    motion.addEventListener('change', refresh, { signal });
    document.addEventListener('visibilitychange', refresh, { signal });
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      size.disconnect();
      observer.disconnect();
    };
  }, []);

  return (
    <div className="saturn">
      <button type="button" ref={button} className="saturn-planet" aria-label="Сменить ракурс Сатурна" aria-describedby="saturn-tip" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home">
        <canvas ref={canvas} aria-hidden="true" />
      </button>
      <span id="saturn-tip">Тяни для поворота · Нажми для смены ракурса</span>
    </div>
  );
}
