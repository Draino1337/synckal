// Рисуем в CSS-пикселях, чтобы у планет и точечного логотипа был одинаковый характер.
type Pen = CanvasRenderingContext2D;
const { sin, cos, round, PI } = Math;
const tau = PI * 2;

export function glow(c: Pen, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

export function spark(c: Pen, x: number, y: number, r: number, color: string) {
  x = round(x);
  y = round(y);
  c.fillStyle = color;
  c.fillRect(x - r, y, r * 2 + 1, 1);
  c.fillRect(x, y - r, 1, r * 2 + 1);
  if (r > 3) c.fillRect(x - 1, y - 1, 3, 3);
  c.fillStyle = '#fff7ea';
  c.fillRect(x, y, 1, 1);
}

function planet(c: Pen, x: number, y: number, ring: boolean) {
  x = round(x);
  y = round(y);
  glow(c, x, y, ring ? 34 : 24, ring ? '#8c58ff61' : '#5f8eff52');
  const palette = ring ? ['#493477', '#684490', '#9565c7', '#bf92ee', '#f6cbff']
    : ['#263261', '#395598', '#5785ca', '#85c6ec', '#d8f5ff'];
  const r = ring ? 12 : 8;
  const bands = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1, 0, 0];
  for (let j = -r; j < r; j += 2) {
    for (let i = -r; i < r; i += 2) {
      const z = Math.sqrt(r * r - (i + 1) ** 2 - (j + 1) ** 2);
      if (isNaN(z)) continue;
      const band = bands[Math.floor((j + r + i * .28 - z * .12 + 24) / 2) % 12];
      const light = (z * .6 - i * .65 - j * .45) / r;
      c.fillStyle = palette[Math.max(0, Math.min(4, round(1 + light * 2.6 + band * .75)))];
      c.fillRect(x + i, y + j, 2, 2);
    }
  }
  if (!ring) return;
  for (let i = 0; i < 144; i++) {
    const u = 24 * cos(i * tau / 144);
    const v = 5 * sin(i * tau / 144);
    if (v < 0 && Math.abs(u) < r) continue;
    c.fillStyle = v < 0 ? '#9f80cc' : u < 4 ? '#ffe4c2' : '#e4b6dd';
    c.fillRect(x + round(u), y + round(v - .31 * u), 2, 2);
  }
}

// Два слоя медленного дрейфа, по ярким звёздам проходит волна мерцания.
export function sky(c: Pen, w: number, h: number, t: number) {
  if (w < 32) return;
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  const mid = h / 2;
  c.font = 'bold 10px monospace';
  for (let i = 1; i <= w / 6; i++) {
    const x = (i * 97.31 + i * i * 7.17 + t * (i % 3 ? .9 : 2.3)) % w;
    const y = 3 + (i * 73.139 % (h - 6));
    const twinkle = .5 + .5 * sin(i * 37 + t * (1 + i % 5 * .31));
    c.globalAlpha = Math.min(1, x / 18, (w - x) / 18) * (.25 + twinkle * .6);
    const color = ['#bbb4fa', '#9079de', '#b4ccff', '#8c72be'][i % 4];
    c.fillStyle = color;
    if (i % 17 === 0) {
      glow(c, x, y, 9, '#8d72ff88');
      spark(c, x, y, 2 + round(twinkle * 2), color);
    } else if (i % 7 === 0) c.fillText(['+', '·', '*', '.'][i % 4], round(x), round(y + 3));
    else c.fillRect(round(x), round(y), i % 5 ? 1 : 2, i % 5 ? 1 : 2);
  }
  c.globalAlpha = 1;
  if (w > 64) planet(c, w * (w > 340 ? .47 : .5) + Math.min(w * .08, 40) * sin(t * .09), mid + 3 * sin(t * .65), true);
  else spark(c, w / 2, mid, 4, '#debfff');
  if (w > 680) planet(c, w * .285 + 19 * cos(t * .16), mid + 7 * sin(t * .32 + 2), false);
  if (w > 340) {
    // Спутник на пунктирной орбите.
    const center = w * .78;
    const radius = Math.min(175, w * .17);
    for (let i = -radius; i < radius; i += 5) {
      c.globalAlpha = .45 * (1 - Math.abs(i / radius));
      c.fillStyle = '#b39beb';
      c.fillRect(round(center + i), round(mid - 12 * sin(i / radius * 2)), 2, 1);
    }
    c.globalAlpha = 1;
    const u = .74 * sin(t * .17);
    c.save();
    c.translate(round(center + u * radius), round(mid - 12 * sin(u * 2)));
    c.rotate(-.25 + .16 * sin(t * .48));
    c.fillStyle = '#b9a4ed';
    c.fillRect(-13, -1, 26, 2);
    c.fillRect(0, -9, 1, 9);
    c.fillStyle = sin(t * 4) > .55 ? '#fff0cb' : '#f690ad';
    c.fillRect(-1, -10, 3, 3);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        c.fillStyle = ['#998cfe', '#7364cc', '#5347a3'][j];
        c.fillRect(side * (8 + 3 * j) - 1, -4, 2, 8);
      }
    }
    c.fillStyle = '#d7c4fc';
    c.fillRect(-4, -5, 9, 10);
    c.fillStyle = '#7964ad';
    c.fillRect(-4, 2, 9, 3);
    c.fillStyle = '#ffdfaa';
    c.fillRect(-2, -3, 5, 3);
    c.restore();
  }
  const p = t % 9;
  if (p > 5 && p < 6.2 && w > 260) {
    const f = (p - 5) / 1.2;
    const x = w * .39 - f * Math.min(190, w * .3);
    c.globalAlpha = sin(PI * f);
    for (let i = 0; i < 35; i++) {
      c.fillStyle = i < 12 ? '#dac4ff' : '#8972c4';
      c.fillRect(round(x + i), round(4 + 40 * f - i * .25), 1, 1);
    }
    spark(c, x, 4 + 40 * f, 2, '#ffe2b9');
  }
  c.restore();
}

export function comet(c: Pen, x: number, y: number, length: number, t: number) {
  c.save();
  for (let i = length; i > 0; i -= 2) {
    const k = 1 - i / length;
    c.globalAlpha = k * k;
    c.fillStyle = k < .65 ? '#9870ff' : '#ffadd8';
    const top = y - 7 * sin(i / 54) + 2 * sin(i / 21 + t * 4);
    c.fillRect(round(x + i), round(top), 2, 2);
    if (i % 6 === 0) c.fillRect(round(x + i), round(top + 7 * sin(i + t * 5)), 2, 2);
  }
  c.restore();
  glow(c, x, y, 18, '#ffb750b0');
  spark(c, x, y, 6, '#ffcc78');
}

export function saucer(c: Pen, x: number, y: number, t: number) {
  c.save();
  c.translate(round(x), round(y));
  glow(c, 0, 0, 23, '#52eed070');
  c.fillStyle = '#abf3ee';
  c.fillRect(-5, -9, 10, 4);
  c.fillStyle = '#67bfcd';
  c.fillRect(-8, -6, 16, 5);
  c.fillStyle = '#403069';
  c.fillRect(-4, -5, 2, 3);
  c.fillRect(2, -5, 2, 3);
  c.fillStyle = '#b098ed';
  c.fillRect(-13, -1, 26, 3);
  c.fillRect(-8, 5, 16, 2);
  c.fillStyle = '#7155af';
  c.fillRect(-16, 1, 32, 4);
  for (let i = -2; i <= 2; i++) {
    c.fillStyle = (Math.floor(t * 6) + i) % 3 ? '#ffe698' : '#d8fff5';
    c.fillRect(i * 6 - 1, 2, 3, 2);
  }
  c.restore();
}
