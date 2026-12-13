export type Scene = 'create' | 'join' | 'leave' | 'disband';

const tau = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const noise = (i: number) => {
  const n = Math.sin(19.73 * i + 5.8) * 43851.13;
  return n - Math.floor(n);
};
const violet = ['#533592', '#7153c2', '#916ae0', '#b390fa', '#cfb2ff', '#e7cdff', '#fff1ff'];
const ice = ['#839af7', '#97c7ff', '#cdf2ff', '#fffaff'];
const rose = ['#d590da', '#ffb4d6', '#ffd4d4', '#fff1d9'];

// Координаты в плоскости экрана. Знаки остаются вертикальными даже при повороте орбиты.
export function drawOrbit(ctx: CanvasRenderingContext2D, mode: Scene, t: number) {
  const forming = mode === 'create';
  const closing = mode === 'disband';
  const leaving = mode === 'leave';
  const fly = mode === 'join' ? 1 - smooth(t / 0.7) : leaving ? smooth((t - 0.17) / 0.7) : 0;
  const dissolve = closing ? smooth((t - 0.08) / 0.72) : 0;
  const zoom = 1 - fly * (leaving ? 1 : 0.87) + (mode === 'join' ? 0.14 * t : 0);
  const tilt = -0.32 + fly * 0.58 - dissolve * 0.5 - (forming ? 0.35 * (1 - smooth(t / 0.7)) : 0);
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  ctx.setTransform(2, 0, 0, 2, 640, 300);
  ctx.clearRect(-320, -150, 640, 300);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 12px Consolas, monospace';

  function glyph(x: number, y: number, ch: string, color: string, a = 1) {
    if (a < 0.015 || Math.abs(x) > 322 || Math.abs(y) > 155) return;
    const edge = Math.min((320 - Math.abs(x)) / 22, (150 - Math.abs(y)) / 20);
    ctx.globalAlpha = clamp(a * edge);
    ctx.fillStyle = color;
    ctx.fillText(ch, x, y);
  }
  function star(x: number, y: number, size: number, light: number) {
    if (light > 0.05) {
      const radius = 8 + size * 6;
      const flare = ctx.createRadialGradient(x, y, 0, x, y, radius);
      flare.addColorStop(0, '#ffedff');
      flare.addColorStop(0.19, '#c69fff88');
      flare.addColorStop(1, '#9665f000');
      ctx.fillStyle = flare;
      ctx.globalAlpha = light * 0.75;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    glyph(x, y, '*', '#fff8e6', light);
    for (let i = 1; i <= size; i++) {
      const a = light * (1 - i / (size + 1));
      for (const sign of [-1, 1]) {
        glyph(x + sign * i * 7, y, '-', rose[2], a);
        glyph(x, y + sign * i * 9, '|', ice[2], a);
      }
    }
  }

  // Звёзды пролетают по лучам с разной глубиной. На выходе направление меняется.
  const flight = mode === 'join' || leaving;
  for (let i = 0; i < 118; i++) {
    const angle = i * 2.4;
    const depth = noise(i);
    const radius = flight ? (depth + (1 - fly) * 0.88) % 1 : depth;
    const x = Math.cos(angle) * (60 + radius * 270);
    const y = Math.sin(angle) * (34 + radius * 126);
    const a = Math.sin(radius * Math.PI) * (0.6 + 0.36 * Math.sin(7 * t + i));
    glyph(x, y, '.+.:*'[i % 5], i % 2 ? ice[2] : violet[5], a);
    if (flight) {
      const speed = 4 * fly * (1 - fly);
      for (let j = 1; j <= 5; j++) {
        const k = 1 + (leaving ? 1 : -1) * j * 0.043;
        glyph(x * k, y * k, j < 3 ? ':' : '.', ice[1], a * speed * (1 - j / 6));
      }
    }
  }

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 148);
  halo.addColorStop(0, '#8466f0');
  halo.addColorStop(0.6, '#6640ce');
  halo.addColorStop(1, '#48249000');
  ctx.globalAlpha = 0.38 * (1 - dissolve) * zoom;
  ctx.fillStyle = halo;
  ctx.fillRect(-150, -150, 300, 300);

  function point(x: number, y: number, id: number, ch: string, color: string, light = 1) {
    const seed = noise(id);
    const drift = forming ? 1 - smooth((t - seed * 0.25) / 0.42)
      : closing ? smooth((t - 0.1 - seed * 0.31) / 0.46) : 0;
    if (drift >= 1) return;
    const bend = drift * (1 + 2 * seed) * (closing ? -1 : 1);
    const scale = zoom * (1 + drift * (1.5 + seed));
    const u = x * scale * cos - y * scale * sin;
    const v = y * scale * cos + x * scale * sin;
    const alpha = light * (1 - drift) * smooth(zoom * 2);
    if (drift > 0.01) {
      const offset = 90 * drift * Math.cos(id);
      glyph(u * Math.cos(bend) - v * Math.sin(bend) + offset,
        v * Math.cos(bend) + u * Math.sin(bend) + offset * 0.5,
        drift > 0.3 ? '.:+*'[id % 4] : ch, drift > 0.12 ? ice[id % 4] : color, alpha);
    } else glyph(u, v, ch, color, alpha);
  }

  // Две половины колец рисуются по разные стороны сферы.
  function rings(front: boolean) {
    for (let band = 0; band < 5; band++) {
      const r = [129, 144, 153, 162, 188][band];
      for (let i = 0; i <= 80; i++) {
        if ((band === 0 || band === 4) && i % 2) continue;
        const a = Math.PI * (i / 80 + (front ? 0 : 1));
        const wave = 0.5 + 0.5 * Math.cos(3 * a + 8 * t + band * 0.4);
        const level = Math.round(3 * wave);
        point(Math.cos(a) * r, Math.sin(a) * r * 0.25, 2000 + band * 200 + i + (front ? 100 : 0),
          ['.', '-', '=+*#'[level], '-', '.'][band], band === 2 ? rose[level] : ice[level],
          (front ? 1 : 0.77) * (band === 2 ? 1 : 0.74));
      }
    }
  }
  rings(false);
  // Широта задаёт полосы, долгота сдвигает облака, нормаль определяет яркость знака.
  for (let row = -10; row <= 10; row++) {
    for (let col = -15; col <= 15; col++) {
      const x = col / 15.25, y = row / 10.25;
      const z2 = 1 - x * x - y * y;
      if (z2 < 0) continue;
      const z = Math.sqrt(z2);
      const longitude = Math.atan2(x, z) + t * 1.85;
      const lat = y - z * 0.23 + 0.045 * Math.sin(4 * longitude + y * 7);
      const clouds = Math.sin(lat * 20) * 0.12 + Math.cos(lat * 33 + longitude) * 0.08;
      const rim = Math.pow(1 - z, 3);
      const value = clamp(0.42 - x * 0.36 - y * 0.31 + z * 0.14 + clouds + rim * 0.47);
      const ch = '.:-=+*x%#@'[Math.round(value * 9)];
      point(col * 6, row * 9, (row + 10) * 31 + col + 15, ch, violet[Math.round(value * 6)]);
    }
  }
  rings(true);

  // Блик движется по внешней орбите, оставляя короткий хвост.
  for (let i = 11; i >= 0; i--) {
    const a = 3.4 - 4.6 * t + i * 0.048;
    const x = Math.cos(a) * 198 * zoom, y = Math.sin(a) * 50 * zoom;
    const u = x * cos - y * sin, v = x * sin + y * cos;
    const light = (1 - dissolve) * smooth(zoom * 2) * (forming ? smooth(t * 3) : 1);
    if (i === 0) star(u, v, 2, light);
    else glyph(u, v, i < 4 ? '+' : '.', rose[3], light * (1 - i / 12));
  }
  star(-212, -60, 1, 0.7 + 0.3 * Math.cos(t * 12));
  star(224, 40, 2, 0.7 + 0.3 * Math.sin(t * 11));
  if (closing || leaving) {
    const flare = closing ? dissolve : fly;
    const light = smooth((flare - 0.42) * 2);
    star(0, 0, Math.round(6 + 5 * Math.sin(flare * Math.PI)), light);
    if (closing) {
      // Последняя вспышка оставляет в центре четырёхлучевую звезду из знаков.
      for (let i = -5; i <= 5; i++) {
        for (let j = -5; j <= 5; j++) {
          const k = Math.abs(i * j);
          if (!k || k > 7) continue;
          glyph(i * 7, j * 10, '@#*+:..'[k - 1], k < 3 ? rose[3] : violet[5], light);
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}
