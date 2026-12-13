import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createSaturnRenderer } from './renderSaturn.ts';

const Den = lazy(() => import('./Den.tsx'));
const motionQuery = '(prefers-reduced-motion: reduce)';
// Обычный вид, сверху, почти с ребра колец и снизу.
const views = [0.37, 0.73, 0.095, -0.47];
// На предельном наклоне в кадре остаётся вся орбита крупного спутника.
const limitPitch = (n: number) => Math.max(-0.72, Math.min(n, 0.74));

export function Saturn() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const [inside, setInside] = useState(false);
  const enter = () => setInside(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const approach = useRef<HTMLCanvasElement>(null);
  const flight = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    if (!inside) return;
    const modal = dialog.current!;
    const source = canvas.current!;
    const portal = approach.current!;
    const rect = source.getBoundingClientRect();
    portal.style.width = rect.width + 'px';
    portal.width = source.width;
    portal.height = source.height;
    portal.getContext('2d')!.drawImage(source, 0, 0);
    modal.showModal();

    // Один и тот же пролёт в обе стороны. Обратный стартует с текущего кадра.
    const x = rect.left + rect.width / 2 - innerWidth / 2;
    const y = rect.top + rect.height / 2 - innerHeight / 2;
    const zoom = 4 * Math.max(innerWidth, innerHeight) / rect.width;
    const timing = { duration: matchMedia(motionQuery).matches ? 0 : 1250, fill: 'both' as const };
    flight.current = [
      portal.animate([
        { transform: 'translate(' + x + 'px,' + y + 'px)', opacity: 1, easing: 'cubic-bezier(.55,0,.8,.52)' },
        { transform: 'scale(' + zoom + ')', opacity: 1, offset: .45 },
        { transform: 'scale(' + zoom * 1.28 + ')', opacity: 0, offset: .62 },
        { transform: 'scale(' + zoom * 1.28 + ')', opacity: 0 },
      ], timing),
      modal.querySelector('.saturn-interior')!.animate([
        { opacity: 0, transform: 'scale(.18)' },
        { opacity: 0, transform: 'scale(.18)', offset: .33, easing: 'cubic-bezier(.2,.75,.18,1)' },
        { opacity: 1, transform: 'scale(1)' },
      ], timing),
      modal.animate([{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1 }], timing),
    ];
    return () => {
      for (const a of flight.current) a.cancel();
      modal.close();
    };
  }, [inside]);

  function leave() {
    const [first] = flight.current;
    if (!first || first.playbackRate < 0) return;
    if (matchMedia(motionQuery).matches) return setInside(false);
    for (const a of flight.current) {
      a.playbackRate = -1.35;
      a.play();
    }
    first.onfinish = () => setInside(false);
  }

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
    const render = createSaturnRenderer(surface);

    function refresh() {
      if (!visible || document.hidden || dialog.current?.open || frame) return;
      frame = requestAnimationFrame(tick);
    }

    function tick(now: number) {
      frame = 0;
      if (!visible || document.hidden || dialog.current?.open) return;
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
      render(longitude, pitch);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    observer.observe(el);
    const modal = dialog.current!;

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
        case '+': case '=': enter(); break;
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

    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.deltaY >= -2 || window.scrollY > 1 || pointer) return;
      event.preventDefault();
      enter();
    }
    const controller = new AbortController();
    const { signal } = controller;
    el.addEventListener('wheel', wheel, { signal, passive: false });
    el.addEventListener('pointerdown', down, { signal });
    el.addEventListener('pointermove', move, { signal });
    el.addEventListener('pointerup', up, { signal });
    el.addEventListener('lostpointercapture', up, { signal });
    el.addEventListener('click', changeView, { signal });
    el.addEventListener('keydown', key, { signal });
    modal.addEventListener('close', refresh, { signal });
    motion.addEventListener('change', refresh, { signal });
    document.addEventListener('visibilitychange', refresh, { signal });
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="saturn">
      <button type="button" ref={button} className="saturn-planet" onDoubleClick={enter} aria-label="Сменить ракурс Сатурна" aria-describedby="saturn-tip" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home Plus">
        <canvas ref={canvas} aria-hidden="true" />
      </button>
      <span id="saturn-tip">Тяни для поворота · Нажми для смены ракурса</span>
      <button className="saturn-zoom" type="button" onClick={enter} title="Колесо вверх или двойной клик">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="6.5" cy="6.5" r="5" /><path d="M10 10l5 5M4 6.5h5M6.5 4v5" />
        </svg>
        Внутрь Сатурна
      </button>
      <dialog ref={dialog} className="saturn-world" aria-label="Внутри Сатурна" onCancel={e => { e.preventDefault(); leave(); }}>
        {inside && <>
          <canvas className="saturn-approach" ref={approach} aria-hidden="true" />
          <div className="saturn-interior">
            <Suspense fallback={<button className="btn btn-ghost" onClick={leave}>К Сатурну</button>}>
              <Den close={leave} />
            </Suspense>
          </div>
        </>}
      </dialog>
    </div>
  );
}
