import { useEffect, useRef } from 'react';

/* Слово, набранное квадратиками (.glitch.dither), под курсором рассыпается: каждый квадратик — частица.
   Частицы отталкиваются от курсора, как от магнита, подхватываются его движением, а рядом с ним
   светятся ярче; без курсора на пружинках собираются обратно с лёгким покачиванием.

   Пока слово в покое, его рисует CSS (квадратики — маска .dither, раз в несколько секунд — глитч).
   При наведении слово прячется, а поверх кладётся холст: текст рисуется на скрытом холсте тем же шрифтом
   в том же месте, режется по той же сетке, что и маска, и каждая клетка — кусочек этой картинки.
   Поэтому в покое холст совпадает с CSS до пикселя, и подмена незаметна. Собрались — холст убирается.
   prefers-reduced-motion — эффекта нет. */

interface Bit {
  sx: number; // где клетка на исходной картинке, css-пикс от края слова
  sy: number;
  x: number; // смещение от своего места
  y: number;
  vx: number;
  vy: number;
}

const MARGIN = 120; // куда частицы могут разлететься за край слова
const RADIUS = 70; // радиус «магнита»
const PUSH = 14000;
const SPRING = 110; // жёсткость пружины к своему месту
const DAMP = 9; // затухание: меньше критического — чуть перелетают и покачиваются

export function ScatterWord({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = el.closest<HTMLElement>('.pl-empty') ?? document.body;
    const inner = el.querySelector<HTMLElement>('span[aria-hidden]')!;

    let cv: HTMLCanvasElement | null = null;
    let ctx: CanvasRenderingContext2D | null = null;
    let src: HTMLCanvasElement | null = null; // текст обычным цветом
    let hot: HTMLCanvasElement | null = null; // он же, раскалённый добела
    let bits: Bit[] = [];
    let cell = 4;
    let dpr = 1;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    // курсор в координатах слова; null — ушёл
    let ptr: { x: number; y: number; vx: number; vy: number; t: number } | null = null;

    // снимок слова: тот же шрифт, то же место, та же сетка, что у маски .dither
    const snapshot = () => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const ics = getComputedStyle(inner);
      const step = parseFloat(cs.getPropertyValue('--d')) || 4;
      cell = parseFloat(cs.getPropertyValue('--s')) || 3;
      dpr = window.devicePixelRatio || 1;
      w = r.width;
      h = r.height;

      const range = document.createRange();
      range.selectNodeContents(inner);
      const tr = range.getBoundingClientRect();
      const paint = (color: string) => {
        const c = document.createElement('canvas');
        c.width = Math.ceil(w * dpr);
        c.height = Math.ceil(h * dpr);
        const g = c.getContext('2d')!;
        g.scale(dpr, dpr);
        g.font = `${ics.fontStyle} ${ics.fontWeight} ${ics.fontSize} ${ics.fontFamily}`;
        if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = ics.letterSpacing;
        g.textBaseline = 'alphabetic';
        g.fillStyle = color;
        const m = g.measureText(text);
        g.fillText(text, tr.left - r.left, tr.top - r.top + m.fontBoundingBoxAscent);
        return c;
      };
      src = paint(ics.color);
      hot = paint('#f4efff');

      // частица — каждая клетка сетки, где есть хоть кусочек буквы
      const data = src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data;
      const inked = (x: number, y: number) => {
        const x0 = Math.floor(x * dpr);
        const y0 = Math.floor(y * dpr);
        const x1 = Math.min(src!.width, Math.ceil((x + cell) * dpr));
        const y1 = Math.min(src!.height, Math.ceil((y + cell) * dpr));
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) if (data[(yy * src!.width + xx) * 4 + 3] > 8) return true;
        return false;
      };
      bits = [];
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (inked(x, y)) bits.push({ sx: x, sy: y, x: 0, y: 0, vx: 0, vy: 0 });

      cv = document.createElement('canvas');
      cv.className = 'scatter';
      cv.width = Math.ceil((w + MARGIN * 2) * dpr);
      cv.height = Math.ceil((h + MARGIN * 2) * dpr);
      const origin = layer === document.body ? { left: -window.scrollX, top: -window.scrollY } : layer.getBoundingClientRect();
      Object.assign(cv.style, {
        left: `${r.left - origin.left - MARGIN}px`,
        top: `${r.top - origin.top - MARGIN}px`,
        width: `${cv.width / dpr}px`,
        height: `${cv.height / dpr}px`,
      });
      ctx = cv.getContext('2d')!;
      layer.appendChild(cv);
    };

    const draw = () => {
      const g = ctx!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w + MARGIN * 2, h + MARGIN * 2);
      // мягкое сияние вокруг курсора
      if (ptr) {
        const glow = g.createRadialGradient(MARGIN + ptr.x, MARGIN + ptr.y, 0, MARGIN + ptr.x, MARGIN + ptr.y, RADIUS * 1.3);
        glow.addColorStop(0, 'rgba(160, 125, 255, 0.22)');
        glow.addColorStop(1, 'rgba(160, 125, 255, 0)');
        g.fillStyle = glow;
        g.fillRect(MARGIN + ptr.x - RADIUS * 1.3, MARGIN + ptr.y - RADIUS * 1.3, RADIUS * 2.6, RADIUS * 2.6);
      }
      // квадратики — в целых пикселях экрана и без сглаживания: при масштабе 125 % дробные края
      // замазали бы промежутки между ними, и слово выглядело бы сплошным
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = false;
      const s = Math.round(cell * dpr);
      for (const b of bits) {
        const sx = Math.round(b.sx * dpr);
        const sy = Math.round(b.sy * dpr);
        const dx = Math.round((MARGIN + b.sx + b.x) * dpr);
        const dy = Math.round((MARGIN + b.sy + b.y) * dpr);
        g.drawImage(src!, sx, sy, s, s, dx, dy, s, s);
        // чем дальше частица от своего места, тем она горячее
        const heat = Math.min(1, Math.hypot(b.x, b.y) / 40);
        if (heat > 0.05) {
          g.globalAlpha = heat;
          g.drawImage(hot!, sx, sy, s, s, dx, dy, s, s);
          g.globalAlpha = 1;
        }
      }
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      cv?.remove();
      cv = null;
      el.classList.remove('gl-live');
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
      last = now;
      let moving = false;
      const damp = Math.exp(-DAMP * dt);
      for (const b of bits) {
        let ax = -SPRING * b.x;
        let ay = -SPRING * b.y;
        if (ptr) {
          const cx = b.sx + b.x + cell / 2 - ptr.x;
          const cy = b.sy + b.y + cell / 2 - ptr.y;
          const d = Math.hypot(cx, cy) || 0.01;
          if (d < RADIUS) {
            const f = (1 - d / RADIUS) ** 2;
            ax += (cx / d) * PUSH * f + ptr.vx * 6 * f;
            ay += (cy / d) * PUSH * f + ptr.vy * 6 * f;
          }
        }
        b.vx = (b.vx + ax * dt) * damp;
        b.vy = (b.vy + ay * dt) * damp;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (Math.abs(b.x) > 0.15 || Math.abs(b.y) > 0.15 || Math.abs(b.vx) > 2 || Math.abs(b.vy) > 2) moving = true;
      }
      // скорость курсора затухает, если он замер
      if (ptr) {
        ptr.vx *= Math.exp(-12 * dt);
        ptr.vy *= Math.exp(-12 * dt);
      }
      if (!ptr && !moving) return stop();
      draw();
    };

    const start = () => {
      if (raf) return;
      snapshot();
      el.classList.add('gl-live');
      last = 0;
      draw();
      raf = requestAnimationFrame(loop);
    };

    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const now = performance.now();
      if (ptr) {
        const k = Math.max(8, now - ptr.t) / 1000;
        ptr.vx = (x - ptr.x) / k;
        ptr.vy = (y - ptr.y) / k;
        ptr.x = x;
        ptr.y = y;
        ptr.t = now;
      } else ptr = { x, y, vx: 0, vy: 0, t: now };
      start();
    };
    const leave = () => (ptr = null);
    const up = (e: PointerEvent) => e.pointerType !== 'mouse' && leave();

    el.addEventListener('pointerenter', move);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', leave);
    return () => {
      stop();
      el.removeEventListener('pointerenter', move);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', leave);
    };
  }, [text]);

  return (
    <span ref={ref} className="glitch dither" data-text={text}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
