import { useEffect, useRef } from 'react';

/* Новогодняя гирлянда под шапкой (WINTER в util.ts). Холст в css-пикселях, браузер увеличивает его без сглаживания.
   Провод-косичка идёт вдоль края шапки, прихвачен скобками и чуть провисает между ними. Лампочки свисают
   на хвостиках разной длины: цоколь с бликом, стекло с раскалённой серединкой и цветной ореол, который смешивается с соседними.
   При загрузке лампочки загораются по очереди слева направо, потом гирлянда сама перебирает режимы,
   как настоящий контроллер: ровный свет, бегущие огни, волна, мерцание, перемигивание через одну, перелив цветов.
   Лампочки слегка покачиваются на ветерке, а если провести мышью у нижнего края шапки — раскачиваются.
   «Уменьшить движение» — просто горят. */

const H = 30; // высота холста: провод, лампочки и ореол под ними
const S = 40; // шаг скобок; лампочек в пролёте две
const WY = 2; // высота провода у скобки
const LEAD = 7; // самый длинный хвостик лампочки
const R = 13; // радиус ореола
const COLORS = ['#ff5a6a', '#ffc54a', '#7ee36a', '#5fd4f5', '#b8a7f0', '#ff7ab8'];
const WIRE = ['#2b4033', '#4d6e55']; // две пряди косички
const STAPLE = '#8a889b';
const STAPLE_LO = '#55545f';
const SOCKET = '#4a4955';
const SOCKET_HI = '#8a889b';
const IGNITE = 1.4; // с — за сколько загорается вся гирлянда
const MODE_LEN = 9; // с на режим
const MODES = ['steady', 'chase', 'wave', 'twinkle', 'swap', 'flow'] as const;
const K = 40; // жёсткость подвеса: качается примерно раз в секунду
const DAMP = 3.2;

const rnd = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const rgb = (s: string) => [1, 3, 5].map((o) => parseInt(s.slice(o, o + 2), 16));
const mix = (a: string, b: string, k: number) => {
  const B = rgb(b);
  return `rgb(${rgb(a)
    .map((v, j) => Math.round(v * (1 - k) + B[j] * k))
    .join(',')})`;
};
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// погасшее стекло — тёмное, но своего цвета; середина горящего — почти белая
const PAL = COLORS.map((c) => ({ lit: c, dim: mix(c, '#141319', 0.72), hot: mix(c, '#ffffff', 0.6) }));

interface Bulb {
  x: number; // точка на проводе, где висит
  y: number;
  len: number; // длина хвостика, px
  k: number; // жёсткость: на длинном хвостике качается медленнее
  c: number; // номер цвета
  ph: number;
  b: number; // яркость 0…1
  dx: number; // отклонение при качании, px
  v: number;
  spark: number; // вспышка в режиме мерцания
}

function glowSprite(c: string) {
  const g = document.createElement('canvas');
  g.width = g.height = R * 2 + 1;
  const x = g.getContext('2d')!;
  const [r, gr, b] = rgb(c);
  const grad = x.createRadialGradient(R + 0.5, R + 0.5, 0, R + 0.5, R + 0.5, R);
  grad.addColorStop(0, `rgba(${r},${gr},${b},0.6)`);
  grad.addColorStop(0.4, `rgba(${r},${gr},${b},0.22)`);
  grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, g.width, g.height);
  return g;
}

export function Garland() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const glows = COLORS.map(glowSprite);
    const wire = document.createElement('canvas'); // провод не меняется — рисуем его один раз
    const t0 = performance.now();
    let bulbs: Bulb[] = [];
    let w = 0;
    let raf = 0;
    let last = 0;
    let acc = 0;

    const build = () => {
      w = canvas.clientWidth;
      canvas.width = wire.width = w;
      canvas.height = wire.height = H;
      const wx = wire.getContext('2d')!;
      bulbs = [];
      // узор отсчитывается от середины экрана — на любой ширине симметричен
      const x0 = Math.round((w / 2) % S) - S;
      // между скобками провод чуть провисает: sin² — у скобки без излома
      const wireY = (x: number) => WY + Math.round(1.6 * Math.sin((Math.PI * (x - x0)) / S) ** 2);
      let py = wireY(x0);
      for (let x = x0; x < w + S; x++) {
        const y = wireY(x);
        wx.fillStyle = WIRE[(x >> 1) & 1];
        wx.fillRect(x, Math.min(y, py), 1, Math.abs(y - py) + 1);
        py = y;
      }
      for (let j = 0, x = x0 + S / 4; x < w + S; j++, x += S / 2) {
        const len = 1 + Math.round(rnd(j + 7) * (LEAD - 1));
        bulbs.push({ x, y: wireY(x), len, k: (K * 3) / (len + 2), c: j % COLORS.length, ph: rnd(j + 99) * 6.28, b: still ? 0.9 : 0, dx: 0, v: 0, spark: 0 });
      }
      // скобки поверх провода: перекладина и две ножки по бокам
      for (let x = x0; x < w + S; x += S) {
        wx.fillStyle = STAPLE;
        wx.fillRect(x - 1, WY - 1, 3, 1);
        wx.fillStyle = STAPLE_LO;
        wx.fillRect(x - 1, WY, 1, 2);
        wx.fillRect(x + 1, WY, 1, 2);
      }
    };

    // яркость и качание за шаг dt; el — секунды с появления. Возвращает сдвиг цветов для перелива
    const step = (dt: number, el: number) => {
      const k = el - IGNITE;
      const mode = k < 0 ? 'ignite' : MODES[Math.floor(k / MODE_LEN) % MODES.length];
      const tick = Math.floor(el * 5);
      const sw = Math.sin(el * 2.6);
      const gust = 0.5 + 0.5 * Math.sin(el * 0.23);
      for (let i = 0; i < bulbs.length; i++) {
        const L = bulbs[i];
        let target = 1;
        let rate = 9;
        if (mode === 'ignite') {
          const at = clamp(L.x / w, 0, 1) * IGNITE;
          target = el < at ? 0 : el < at + 0.18 ? (Math.random() < 0.5 ? 1 : 0.15) : 1; // вспыхивает с дрожью
          rate = 22;
        } else if (mode === 'steady') {
          target = 0.82 + 0.18 * Math.sin(el * 2.1 + L.ph);
        } else if (mode === 'chase') {
          target = (((i - tick) % 3) + 3) % 3 === 0 ? 1 : 0.08;
          rate = 16;
        } else if (mode === 'wave') {
          target = 0.1 + 0.9 * Math.max(0, Math.sin(i * 0.42 - el * 3.4)) ** 2;
        } else if (mode === 'twinkle') {
          if (Math.random() < dt * 0.8) L.spark = 1;
          L.spark *= Math.exp(-dt * 3);
          target = 0.28 + 0.72 * L.spark;
          rate = 20;
        } else if (mode === 'swap') {
          target = 0.08 + 0.92 * clamp(0.5 + 2.5 * (i % 2 ? sw : -sw), 0, 1);
        }
        L.b += (target - L.b) * Math.min(1, dt * rate);
        // пружина с затуханием и ветерок, бегущий вдоль провода; мелкими шагами, чтобы не разболталась на редких кадрах
        const wind = K * 0.6 * Math.sin(el * 0.9 - L.x * 0.02) * gust;
        for (let n = Math.ceil(dt * 60), h = dt / n; n > 0; n--) {
          L.v += (-L.k * L.dx - DAMP * L.v + wind) * h;
          L.dx = clamp(L.dx + L.v * h, -6, 6);
        }
      }
      return mode === 'flow' ? Math.floor(el * 2.5) : 0;
    };

    const draw = (shift: number) => {
      ctx.clearRect(0, 0, w, H);
      ctx.globalAlpha = 1;
      ctx.drawImage(wire, 0, 0);
      // ореолы — сложением: у соседних лампочек свет смешивается
      ctx.globalCompositeOperation = 'lighter';
      for (const L of bulbs) {
        if (L.b < 0.02) continue;
        ctx.globalAlpha = L.b;
        ctx.drawImage(glows[(L.c + shift) % COLORS.length], L.x + Math.round(L.dx) - R, L.y + L.len + 6 - R);
      }
      ctx.globalCompositeOperation = 'source-over';
      for (const L of bulbs) {
        const p = PAL[(L.c + shift) % COLORS.length];
        const d = Math.round(L.dx);
        const cx = L.x + d;
        const top = L.y + L.len + 1;
        const gy = top + 3;
        ctx.globalAlpha = 1;
        // хвостик от провода к цоколю, отклоняется вместе с лампочкой
        for (let i = 1; i <= L.len; i++) {
          ctx.fillStyle = WIRE[i & 1];
          ctx.fillRect(L.x + Math.round((d * i) / (L.len + 1)), L.y + i, 1, 1);
        }
        ctx.fillStyle = SOCKET;
        ctx.fillRect(cx - 1, top, 3, 3);
        ctx.fillStyle = SOCKET_HI;
        ctx.fillRect(cx - 1, top, 1, 3);
        // стекло каплей вниз: сначала погасшее, поверх — горящее с текущей яркостью
        for (const [col, a] of [
          [p.dim, 1],
          [p.lit, L.b],
        ] as const) {
          ctx.fillStyle = col;
          ctx.globalAlpha = a;
          ctx.fillRect(cx - 2, gy, 5, 3);
          ctx.fillRect(cx - 1, gy + 3, 3, 1);
          ctx.fillRect(cx, gy + 4, 1, 1);
        }
        ctx.fillStyle = p.hot;
        ctx.globalAlpha = L.b;
        ctx.fillRect(cx, gy + 1, 1, 2);
        // блик слева сверху
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.18 + 0.6 * L.b;
        ctx.fillRect(cx - 1, gy, 1, 1);
        ctx.globalAlpha *= 0.5;
        ctx.fillRect(cx - 2, gy + 1, 1, 1);
      }
    };

    // мышь у нижнего края шапки толкает ближние лампочки по ходу движения
    let mx = -1;
    let mt = 0;
    const onMove = (e: PointerEvent) => {
      const vx = mx < 0 || e.timeStamp - mt > 100 ? 0 : (e.clientX - mx) / Math.max(8, e.timeStamp - mt); // px/мс
      mx = e.clientX;
      mt = e.timeStamp;
      const r = canvas.getBoundingClientRect();
      if (e.clientY < r.top - 16 || e.clientY > r.top + H) return;
      const x = e.clientX - r.left;
      for (const L of bulbs) {
        const dist = Math.abs(L.x - x);
        if (dist < 26) L.v = clamp(L.v + vx * 22 * (1 - dist / 26), -30, 30); // размах — до 4–5 px
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      acc += last ? Math.min(now - last, 64) : 16;
      last = now;
      if (acc < 33) return; // гирлянде хватает 30 кадров в секунду
      const dt = acc / 1000;
      acc = 0;
      draw(step(dt, (now - t0) / 1000));
    };

    build();
    if (still) draw(0);
    else {
      raf = requestAnimationFrame(loop);
      window.addEventListener('pointermove', onMove, { passive: true });
    }
    const onResize = () => {
      build();
      if (still) draw(0);
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return <canvas ref={ref} className="garland" aria-hidden="true" />;
}
