import { useEffect, useRef } from 'react';

/* «divan.watch» в логотипе — точечным табло из квадратиков, как часы справа в шапке, только жирнее:
   штрихи в две точки толщиной, а зазор между квадратиками — один пиксель экрана.
   «divan» светлый, почти белый, «.watch» — фиолетовый; сверху вниз буквы чуть темнеют, вокруг свечение.
   Под курсором (ссылку слушаем снаружи) буквы по очереди подпрыгивают волной вслед за котиком.
   prefers-reduced-motion — без волны. */

// строчные 7 точек в высоту: верхние две строки — для «d», «h», «t» и точки над «i»
const FONT: Record<string, string[]> = {
  d: ['....##', '....##', '.#####', '##..##', '##..##', '##..##', '.#####'],
  i: ['##', '..', '##', '##', '##', '##', '##'],
  v: ['......', '......', '##..##', '##..##', '##..##', '.####.', '..##..'],
  a: ['......', '......', '.####.', '....##', '.#####', '##..##', '.#####'],
  n: ['......', '......', '#####.', '##..##', '##..##', '##..##', '##..##'],
  '.': ['..', '..', '..', '..', '..', '##', '##'],
  w: ['.......', '.......', '##...##', '##...##', '##.#.##', '#######', '.##.##.'],
  t: ['.##..', '.##..', '#####', '.##..', '.##..', '.##..', '..###'],
  c: ['.....', '.....', '.####', '##...', '##...', '##...', '.####'],
  h: ['##....', '##....', '#####.', '##..##', '##..##', '##..##', '##..##'],
};
const WORD = 'divan.watch';
const SPLIT = 5; // с этой буквы — фиолетовая часть

const LIGHT = ['#ffffff', '#f7f4ff', '#efe9ff', '#e6defe', '#ddd3fc', '#d4c8fa', '#cbbdf7'];
const PURPLE = ['#e6dcff', '#d4c4ff', '#c2acfb', '#b097f6', '#9f83f2', '#9174ee', '#8566ea'];

const GAP = 1; // клеток между буквами
const PAD = 4; // запас под свечение и прыжок, css-пикс
const ROWS = 7;

// где начинается каждая буква, в клетках
const START: number[] = [];
let COLS = 0;
for (const c of WORD) {
  START.push(COLS);
  COLS += FONT[c][0].length + GAP;
}
COLS -= GAP;

export function LogoWord() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const link = cv.closest('a') ?? cv;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = matchMedia('(max-width: 600px)');
    // рисуем прямо в пикселях экрана (и при масштабе 125 %), чтобы края квадратиков были чёткими
    let pitch = 4; // шаг сетки, пикс экрана
    let pad = PAD;
    let dpr = 1;
    let hov = false;
    let t0 = 0;
    let raf = 0;

    const size = () => {
      dpr = window.devicePixelRatio || 1;
      // Оставляем место для неба на телефоне без дробного сжатия пикселей букв.
      const maxPitch = Math.floor((document.documentElement.clientWidth - 177) * dpr / COLS);
      pitch = small.matches ? Math.max(2, Math.min(Math.round(3 * dpr), maxPitch)) : Math.round(4 * dpr);
      pad = Math.round(PAD * dpr);
      cv.width = COLS * pitch + pad * 2;
      cv.height = ROWS * pitch + pad * 2;
      cv.style.width = `${cv.width / dpr}px`;
      cv.style.height = `${cv.height / dpr}px`;
    };

    // буква k подпрыгивает на 3 пикс, как .logo-cat в base.css (hop): волна 1.4 с, сдвиг 45 мс на букву
    const lift = (k: number, now: number) => {
      if (!hov || still) return 0;
      const p = (((now - t0 - (k + 1) * 45) % 1400) + 1400) % 1400;
      return p >= 140 && p < 280 ? Math.round(3 * dpr) : 0;
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      // квадратик — на весь шаг без одного пикселя экрана: так буквы жирные, но точки всё ещё видны
      const side = pitch - 1;
      for (const glow of [true, false]) {
        ctx.shadowBlur = glow ? 7 * dpr : 0;
        [...WORD].forEach((c, k) => {
          const purple = k >= SPLIT;
          ctx.shadowColor = !glow ? 'transparent' : purple ? 'rgba(150, 115, 255, 0.85)' : 'rgba(200, 185, 255, 0.45)';
          const dy = lift(k, now);
          FONT[c].forEach((row, y) => {
            ctx.fillStyle = (purple ? PURPLE : LIGHT)[y];
            for (let x = 0; x < row.length; x++) {
              if (row[x] === '#') ctx.fillRect(pad + (START[k] + x) * pitch, pad + y * pitch - dy, side, side);
            }
          });
        });
      }
    };

    const loop = (now: number) => {
      draw(now);
      raf = hov ? requestAnimationFrame(loop) : 0;
    };
    const on = () => {
      if (hov || still) return;
      hov = true;
      t0 = performance.now();
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const off = () => {
      hov = false;
      if (!raf) draw(performance.now());
    };
    const redraw = () => (size(), draw(performance.now()));

    redraw();
    // resize — ещё и смена масштаба экрана, когда окно переносят на другой монитор
    const events = { pointerenter: on, pointerleave: off, focus: on, blur: off };
    for (const [name, fn] of Object.entries(events)) link.addEventListener(name, fn);
    small.addEventListener('change', redraw);
    window.addEventListener('resize', redraw);
    return () => {
      cancelAnimationFrame(raf);
      for (const [name, fn] of Object.entries(events)) link.removeEventListener(name, fn);
      small.removeEventListener('change', redraw);
      window.removeEventListener('resize', redraw);
    };
  }, []);

  return <canvas ref={ref} className="logo-word" aria-hidden="true" />;
}
