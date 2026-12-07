import { useEffect, useRef } from 'react';

/* Часы справа в шапке — светящееся точечное табло, набранное квадратиками, как «вместе» на главной.
   Цифры 5×7 точек с фиолетовым градиентом сверху вниз и свечением, невключённые точки еле видны,
   как на настоящем индикаторе. Двоеточие плавно дышит, секунды — мелкими цифрами 3×5 рядом.
   Когда цифра меняется, её точки пересыпаются в случайном порядке, вспыхивая при включении.
   prefers-reduced-motion — без пересыпания и дыхания. */

// цифры 5×7 и 3×5: строки сверху вниз, 1 — точка горит
const BIG: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};
const SMALL: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
};

// размеры в css-пикселях; на холсте они округляются до пикселей экрана (и при масштабе 125 %), чтобы точки были чёткими
const P = 3; // шаг сетки крупных цифр
const SP = 2; // шаг сетки секунд
const PAD = 5; // запас под свечение
const SEC_GAP = 6; // от минут до секунд
const BIG_W = 5 * 4 + 1 + 4; // четыре цифры по 5, двоеточие и пять промежутков по 1 — в клетках
const FLIP = 320; // мс на пересыпание цифры

// градиент по строке: светло-лавандовый сверху, насыщенный фиолетовый снизу
const ROW = ['#efe8ff', '#ddd0ff', '#cbb8fb', '#b9a2f6', '#a78cf2', '#977aee', '#8a6aea'];

interface Glyph {
  ch: string; // что показано сейчас
  from: string; // что было до смены
  at: number; // когда сменилось
  delay: number[]; // у каждой точки своя задержка
}

export function HeaderClock() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // всё в пикселях экрана: шаг сетки целый, зазор между точками — один пиксель экрана
    let dpr = 1;
    let p = P;
    let sp = SP;
    let pad = PAD;
    let gap = SEC_GAP;
    const size = () => {
      dpr = window.devicePixelRatio || 1;
      p = Math.round(P * dpr);
      sp = Math.round(SP * dpr);
      pad = Math.round(PAD * dpr);
      gap = Math.round(SEC_GAP * dpr);
      cv.width = pad * 2 + BIG_W * p + gap + 7 * sp;
      cv.height = pad * 2 + 7 * p;
      cv.style.width = `${cv.width / dpr}px`;
      cv.style.height = `${cv.height / dpr}px`;
    };
    size();

    const slot = (ch: string, n: number): Glyph => ({ ch, from: ch, at: -1e9, delay: Array.from({ length: n }, () => Math.random() * FLIP * 0.7) });
    const glyphs: Glyph[] = [...Array(4)].map(() => slot('0', 35)).concat([...Array(2)].map(() => slot('0', 15)));
    let first = true;

    const set = (now: number) => {
      const d = new Date();
      const s = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('');
      [...s].forEach((ch, i) => {
        const g = glyphs[i];
        if (g.ch === ch) return;
        g.from = first || still ? ch : g.ch;
        g.ch = ch;
        g.at = now;
        g.delay = g.delay.map(() => Math.random() * FLIP * 0.7);
      });
      first = false;
    };

    // точка в клетке (x, y) сетки с началом (ox, oy) и шагом step, k — яркость 0..1, flash — вспышка при включении
    const dot = (ox: number, oy: number, x: number, y: number, step: number, color: string, k: number, flash: number) => {
      if (k <= 0) return;
      ctx.globalAlpha = k;
      ctx.fillStyle = flash > 0 ? '#ffffff' : color;
      ctx.fillRect(ox + x * step, oy + y * step, step - Math.max(1, Math.round(dpr)), step - Math.max(1, Math.round(dpr)));
    };

    let glowing = false;
    const drawGlyph = (g: Glyph, font: Record<string, string[]>, ox: number, oy: number, step: number, dim: number, now: number) => {
      const rows = font[g.ch];
      const old = font[g.from];
      const t = now - g.at;
      const w = rows[0].length;
      rows.forEach((row, y) =>
        [...row].forEach((c, x) => {
          const i = y * w + x;
          const flipped = t >= g.delay[i];
          const on = (flipped ? c : old[y][x]) === '1';
          const color = font === BIG ? ROW[y] : ROW[Math.min(6, y + 2)];
          // только что включившаяся точка на миг вспыхивает белым
          const flash = flipped && c === '1' && old[y][x] !== '1' && t - g.delay[i] < 70 ? 1 : 0;
          if (on) dot(ox, oy, x, y, step, color, dim, flash);
          else if (!glowing) dot(ox, oy, x, y, step, '#b8a7f0', 0.045 * dim, 0); // невключённая точка, без свечения
        }),
      );
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      // свечение — тот же рисунок, размытый под чёткими точками
      for (const glow of [true, false]) {
        glowing = glow;
        ctx.shadowColor = glow ? 'rgba(150, 115, 255, 0.9)' : 'transparent';
        ctx.shadowBlur = glow ? 7 * dpr : 0;
        [0, 6, 14, 20].forEach((x, k) => drawGlyph(glyphs[k], BIG, pad + x * p, pad, p, 1, now));
        // двоеточие дышит раз в секунду
        const breath = still ? 1 : 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(((now % 1000) / 1000) * Math.PI * 2));
        dot(pad, pad, 12, 2, p, ROW[2], breath, 0);
        dot(pad, pad, 12, 4, p, ROW[4], breath, 0);
        // секунды мелко, по нижнему краю крупных цифр
        const sx = pad + BIG_W * p + gap;
        const sy = pad + 7 * p - 5 * sp;
        glyphs.slice(4).forEach((g, k) => drawGlyph(g, SMALL, sx + k * 4 * sp, sy, sp, 0.62, now));
      }
      ctx.globalAlpha = 1;
    };

    set(performance.now());
    draw(performance.now());
    // resize — ещё и смена масштаба экрана, когда окно переносят на другой монитор
    const onResize = () => (size(), draw(performance.now()));
    window.addEventListener('resize', onResize);
    if (still) {
      const id = setInterval(() => (set(0), draw(0)), 1000);
      return () => (clearInterval(id), window.removeEventListener('resize', onResize));
    }
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 30) return;
      last = now;
      set(now);
      draw(now);
    };
    raf = requestAnimationFrame(loop);
    return () => (cancelAnimationFrame(raf), window.removeEventListener('resize', onResize));
  }, []);

  return <canvas ref={ref} className="hclock" role="img" aria-label="Часы" />;
}
