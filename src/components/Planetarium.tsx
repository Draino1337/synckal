import { useEffect, useRef, useImperativeHandle, useState, useLayoutEffect } from 'react';
import { latitude, makeSky, programs, type View } from './planetariumSky.ts';
import { Icon } from './Icon.tsx';

const WU = 240,
  COLS = 240,
  ROWS = 66,
  SC = WU / COLS;
const H = ROWS * SC * 2;
type P2 = [number, number];
interface Grp {
  a: P2;
  w: P2;
  k: number;
}

const SEAT: Grp = { a: [74, 42], w: [190, 119], k: 0.98 };
const toW = (g: Grp, x: number, y: number): P2 => [g.w[0] + (x - g.a[0]) * g.k, g.w[1] + (y - g.a[1]) * g.k];
const toL = (g: Grp, x: number, y: number): P2 => [g.a[0] + (x - g.w[0]) / g.k, g.a[1] + (y - g.w[1]) / g.k];

const RAMP = ' .,:;+x%#@';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5);

type RGB = [number, number, number];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/* ───── формулы расстояния (отрицательное — внутри) ───── */
const box = (x: number, y: number, cx: number, cy: number, hx: number, hy: number, r: number) => {
  const qx = Math.abs(x - cx) - hx + r;
  const qy = Math.abs(y - cy) - hy + r;
  const mx = Math.max(qx, 0),
    my = Math.max(qy, 0);
  return Math.sqrt(mx * mx + my * my) + Math.min(Math.max(qx, qy), 0) - r;
};
const ell = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => {
  const px = (x - cx) / rx,
    py = (y - cy) / ry;
  // sqrt вместо hypot: кот считается попиксельно, hypot в разы медленнее
  const k0 = Math.sqrt(px * px + py * py);
  const k1 = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry));
  return k1 < 1e-6 ? -Math.min(rx, ry) : (k0 * (k0 - 1)) / k1;
};
const cap = (x: number, y: number, ax: number, ay: number, bx: number, by: number, ra: number, rb = ra) => {
  const pax = x - ax,
    pay = y - ay,
    bax = bx - ax,
    bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  const qx = pax - bax * h,
    qy = pay - bay * h;
  return Math.sqrt(qx * qx + qy * qy) - (ra + (rb - ra) * h);
};
const tri = (x: number, y: number, [ax, ay]: P2, [bx, by]: P2, [cx, cy]: P2) => {
  const e0x = bx - ax,
    e0y = by - ay,
    e1x = cx - bx,
    e1y = cy - by,
    e2x = ax - cx,
    e2y = ay - cy;
  const v0x = x - ax,
    v0y = y - ay,
    v1x = x - bx,
    v1y = y - by,
    v2x = x - cx,
    v2y = y - cy;
  const h0 = clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const h1 = clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const h2 = clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);
  const q0 = (v0x - e0x * h0) ** 2 + (v0y - e0y * h0) ** 2;
  const q1 = (v1x - e1x * h1) ** 2 + (v1y - e1y * h1) ** 2;
  const q2 = (v2x - e2x * h2) ** 2 + (v2y - e2y * h2) ** 2;
  const s = Math.sign(e0x * e2y - e0y * e2x);
  const s0 = s * (v0x * e0y - v0y * e0x),
    s1 = s * (v1x * e1y - v1y * e1x),
    s2 = s * (v2x * e2y - v2y * e2x);
  return -Math.sqrt(Math.min(q0, q1, q2)) * Math.sign(Math.min(s0, s1, s2));
};
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

const M = {
  Dome: 0,
  Carpet: 1,
  Velvet: 2,
  Seam: 3,
  Metal: 4,
  Steel: 5,
  Lens: 6,
  Desk: 7,
  Display: 8,
  Cove: 9,
  Fur: 10,
  Cream: 11,
  Pink: 12,
} as const;
type M = (typeof M)[keyof typeof M];
const MATS: Record<M, RGB> = {
  [M.Dome]: [75, 63, 151],
  [M.Carpet]: [49, 37, 83],
  [M.Velvet]: [114, 78, 193],
  [M.Seam]: [164, 139, 238],
  [M.Metal]: [97, 94, 155],
  [M.Steel]: [183, 189, 247],
  [M.Lens]: [195, 224, 255],
  [M.Desk]: [67, 67, 120],
  [M.Display]: [109, 231, 238],
  [M.Cove]: [255, 173, 92],
  [M.Fur]: [251, 149, 78],
  [M.Cream]: [255, 225, 184],
  [M.Pink]: [252, 133, 155],
};
const weave = (x: number, y: number) => ((Math.floor(x) + Math.floor(y / 2)) & 1 ? 1 : 0.9);
const velvet = (x: number, y: number) => (0.88 + 0.12 * Math.sin(x * 1.7 + 2 * Math.sin(y * 0.5))) * weave(x, y);
interface Pose {
  hx: number; // центр головы
  hy: number;
  br: number; // дыхание −1…1
  earL: number; // подёргивание ушей, рад
  earR: number;
  flick: number; // кончик хвоста −1…1
}
const rot = ([x, y]: P2, [ox, oy]: P2, a: number): P2 => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c];
};
const shrink = (pts: P2[], k: number): P2[] => {
  const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3,
    cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
  return pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k + 0.5] as P2);
};

// глаза в координатах кота: центр и полуоси; дальний (левый) чуть меньше — голова повёрнута к телевизору
const eyeSpots = (p: Pose): [number, number, number, number][] => [
  [p.hx - 4.6, p.hy - 0.6, 1.45, 1.05],
  [p.hx + 1.1, p.hy - 0.9, 1.7, 1.2],
];

function makeCat(p: Pose) {
  const { hx, hy, br } = p;
  // тело — «батон» на кресле, справа бедро; грудка под головой
  const by = 35.6 - br * 0.25,
    bry = 6.6 + br * 0.35;
  const ear = (a: P2, b: P2, c: P2, ang: number) => {
    const o: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return [a, rot(b, o, ang), rot(c, o, ang)] as P2[];
  };
  const eL = ear([hx - 7.4, hy - 2.6], [hx - 2.4, hy - 5.9], [hx - 6.8, hy - 11.4], p.earL);
  const eR = ear([hx + 1.8, hy - 6.1], [hx + 7, hy - 3.2], [hx + 6.2, hy - 11.8], p.earR);
  const iL = shrink(eL, 0.5);
  const iR = shrink(eR, 0.5);
  // круглая голова, внизу шире — пухлые щёки; морда повёрнута к куполу
  const head = (x: number, y: number) =>
    smin(ell(x, y, hx, hy, 7.8, 6.6), ell(x, y, hx - 0.8, hy + 2.3, 7.4, 4.3), 2);
  const body = (x: number, y: number) => {
    let b = smin(ell(x, y, 77.5, by, 15.5 + br * 0.12, bry), ell(x, y, 88, 36.6 - br * 0.2, 6.6, 6.2), 3);
    b = smin(b, ell(x, y, 66.5, 37.5, 6, 5), 2.5);
    return Math.min(
      smin(b, head(x, y), 2.6),
      tri(x, y, eL[0], eL[1], eL[2]) - 0.5,
      tri(x, y, eR[0], eR[1], eR[2]) - 0.5,
    );
  };
  // короткие лапки выглядывают из-под подбородка, задняя — из-под живота у бедра; к кончику чуть шире
  const paws = (x: number, y: number) =>
    Math.min(
      cap(x, y, 64.6, 41.8, 60.8, 42.1, 1.5, 1.8),
      cap(x, y, 67, 43, 63.2, 43.4, 1.45, 1.75),
      cap(x, y, 86.4, 42, 82.6, 43.1, 1.4, 1.7),
    );
  const f = p.flick;
  const T: P2[] = [
    [92.5, 40.5],
    [94.2, 44.4],
    [90.5, 47.2],
    [83, 48.2],
    [76.5 + f * 0.8, 47.4 - f * 1.4],
    [71.5 + f * 1.8, 46 - f * 3.2],
  ];
  const tail = (x: number, y: number) => {
    let d = 1e9;
    for (let i = 0; i < T.length - 1; i++) {
      const r0 = 2.15 - i * 0.14,
        r1 = 2.15 - (i + 1) * 0.14;
      d = Math.min(d, cap(x, y, T[i][0], T[i][1], T[i + 1][0], T[i + 1][1], r0, r1));
    }
    return d;
  };
  const stripe = (x: number, y: number) => {
    const s = Math.sin(x * 0.95 + 1.3 * Math.sin(y * 0.42));
    return s > 0.45 ? 0.62 : s > 0.15 ? 0.82 : 1;
  };
  // материал и узор меха внутри тела
  const mat = (x: number, y: number): [M, number] => {
    if (tri(x, y, iL[0], iL[1], iL[2]) < 0 || tri(x, y, iR[0], iR[1], iR[2]) < 0) return [M.Pink, 1];
    // светлая мордочка с подбородком и грудка
    if (ell(x, y, hx - 3.8, hy + 3.2, 4.2, 2.7) < 0) return [M.Cream, 1];
    if (ell(x, y, 65.6, 38.8, 3.8, 2.8) < 0 && head(x, y) > 0) return [M.Cream, 1];
    const inHead = head(x, y) < 0;
    // на лбу — полоски буквой «М»
    if (inHead)
      return [M.Fur, y < hy - 2.4 && x > hx - 5.5 && x < hx + 4.5 && Math.sin((x - hx) * 2.2) > 0.3 ? 0.66 : 1];
    return [M.Fur, y > by + 3.5 ? 1 : stripe(x, y)];
  };
  return { body, paws, tail, mat, stripe, head };
}

/* нормаль поверхности: по наклону формулы, у края — вбок, к середине — на зрителя */
function normal(
  f: (x: number, y: number) => number,
  x: number,
  y: number,
  bevel: number,
  out: Float32Array,
  o: number,
) {
  const e = 0.3;
  const d = f(x, y);
  let gx = f(x + e, y) - f(x - e, y);
  let gy = f(x, y + e) - f(x, y - e);
  const gl = Math.hypot(gx, gy) || 1;
  gx /= gl;
  gy /= gl;
  let nx = 0,
    ny = 0,
    nz = 1;
  if (bevel > 0) {
    const k = clamp(1 + d / bevel, 0, 0.995);
    const s = k / Math.sqrt(1 - k * k);
    nx = gx * s;
    ny = gy * s;
    const l = Math.hypot(nx, ny, 1);
    nx /= l;
    ny /= l;
    nz = 1 / l;
  }
  out[o] = nx;
  out[o + 1] = ny;
  out[o + 2] = nz;
  return [gx, gy, d] as const;
}

/* символ края: по направлению границы и где она проходит внутри клетки */
function edgeChar(gx: number, gy: number, d: number, round: boolean) {
  const ax = Math.abs(gx),
    ay = Math.abs(gy);
  if (ay > ax * 2.4) {
    const by = -gy * d;
    return by > 0.35 * SC ? '_' : by < -0.35 * SC ? '¯' : '-';
  }
  if (ax > ay * 2.4) return round ? (gx < 0 ? '(' : ')') : '|';
  return gx * gy > 0 ? '/' : '\\';
}

const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];

type Mood = 'watch' | 'drowsy' | 'yawn' | 'sleep' | 'happy';
interface Particle {
  k: 'z' | 'heart' | 'purr';
  x: number;
  y: number;
  vx: number;
  vy: number;
  t0: number;
  life: number;
  ch: string;
}

const rect = (x: number, y: number, right: number, bottom: number) => ({
  left: (x / WU) * 100 + '%',
  top: (y / (ROWS * 2 * SC)) * 100 + '%',
  width: ((right - x) / WU) * 100 + '%',
  height: ((bottom - y) / (ROWS * 2 * SC)) * 100 + '%',
});

type Context = CanvasRenderingContext2D;
type Field = (x: number, y: number) => number;
const ink = ([r, g, b]: RGB, k: number) =>
  'rgb(' + Math.round(r * k) + ',' + Math.round(g * k) + ',' + Math.round(b * k) + ')';
const horizon = (x: number) => 76 - 7 * ((x - 120) / 120) ** 2;
const roof = (x: number) => 73 - 71 * Math.sqrt(Math.max(0, 1 - ((x - 120) / 119) ** 2));

const hubs = [-1, 1].map(
  (sign) => [120 + sign * 23 * Math.cos(latitude), 67 - sign * 23 * Math.sin(latitude)] as P2,
);
const turn = (t: number) => (t * 2 * Math.PI) / 240;

const portraitHubs = [-1, 1].map(
  (sign) => [30 + sign * 10 * Math.cos(latitude), 66 - sign * 10 * Math.sin(latitude)] as P2,
);
function hall(ctx: Context, unit: number, occlusion?: Context) {
  const portrait = ctx.canvas.width === 60 * unit;
  const char = (x: number, y: number, mark: string, color: string) => {
    ctx.fillStyle = color;
    ctx.fillText(mark, x * unit, y * unit);
  };
  const glow = (x: number, y: number, radius: number, color: string) => {
    const r = radius * unit;
    const grad = ctx.createRadialGradient(x * unit, y * unit, 0, x * unit, y * unit, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(x * unit - r, y * unit - r, 2 * r, 2 * r);
  };
  const n = new Float32Array(3);
  // Сканируем только прямоугольник предмета. Более близкий слой закрывает дальний.
  function surface(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    d: Field,
    mat: M,
    bevel: number,
    texture?: Field,
  ) {
    const base = MATS[mat];
    for (let j = Math.max(0, Math.floor((cy - ry) / 2)); j < Math.min(ROWS, (cy + ry) / 2); j++) {
      for (let i = Math.max(0, Math.floor(cx - rx)); i < Math.min(COLS, cx + rx); i++) {
        const x = i + 0.5,
          y = j * 2 + 1;
        if (d(x, y) > 0.5) continue;
        const [gx, gy, dist] = normal(d, x, y, bevel, n, 0);
        const light = (lx: number, ly: number, z: number) => {
          const dx = lx - x,
            dy = ly - y,
            l = Math.sqrt(dx * dx + dy * dy + z * z);
          return Math.max(0, (n[0] * dx + n[1] * dy + n[2] * z) / l) / (1 + (l * l) / 1800);
        };
        const rim = dist > -0.55;
        const lum =
          (0.31 +
            0.33 * n[2] -
            0.36 * n[1] -
            0.14 * n[0] +
            0.6 * light(117, 57, 22) +
            0.52 * light(37, 103, 12) +
            0.42 * light(183, 93, 15)) *
          (texture?.(x, y) ?? 1);
        const bayer = BAYER[(i & 3) + 4 * (j & 3)];
        const glyph = rim
          ? edgeChar(gx, gy, dist, bevel > 2)
          : RAMP[clamp(Math.round(lum * 6 + bayer * 1.6), 1, 9)];
        ctx.fillStyle = ink(base, 0.08 + 0.15 * lum);
        ctx.fillRect(i * unit, j * 2 * unit, unit, 2 * unit);
        if (y > 54 && y < 92) occlusion?.clearRect(i * unit, j * 2 * unit, unit, 2 * unit);
        char(x, y, glyph, ink(base, clamp(lum + (rim ? 0.23 : 0), 0.22, 1.5)));
      }
    }
  }
  const slab = (x: number, y: number, w: number, h: number, r: number, m: M) =>
    surface(x, y, w + 1, h + 1, (u, v) => box(u, v, x, y, w, h, r), m, r);
  const bar = (x: number, y: number, a: number, b: number, r: number, m: M) =>
    surface(
      (x + a) / 2,
      (y + b) / 2,
      Math.abs(x - a) / 2 + r + 1,
      Math.abs(y - b) / 2 + r + 1,
      (u, v) => cap(u, v, x, y, a, b, r, r),
      m,
      r,
    );
  const oval = (x: number, y: number, w: number, h: number, m: M) =>
    surface(x, y, w + 1, h + 1, (u, v) => ell(u, v, x, y, w, h), m, h);

  function portraitHall() {
    const h = ctx.canvas.height;
    ctx.fillStyle = '#0f0b20';
    ctx.fillRect(0, 64 * unit, 60 * unit, h - 64 * unit);
    for (let i = 0; i < 60; i++) {
      const x = i + 0.5,
        y = roof(x * 4),
        crest = 61 + Math.sin(x * 0.32) + 0.75 * Math.cos(x * 1.2);
      ctx.fillStyle = '#080715';
      ctx.fillRect(i * unit, 0, unit, y * unit);
      char(x, y, '.', '#ad92df');
      ctx.fillStyle = '#191329';
      ctx.fillRect(i * unit, crest * unit, unit, (65 - crest) * unit);
      char(x, crest, '~', '#be9cd6');
      for (let j = 67; j < 108; j += 2) char(x, j, (i + j) % 3 ? '.' : ':', '#382858');
    }
    for (const side of [-1, 1]) {
      for (let j = 72; j < 107; j += 6) {
        const x = 30 + side * (j - 51) * 0.24;
        glow(x, j, 2.6, '#ffb0505c');
        char(x, j, '=', '#ffc489');
      }
      for (const [base, w] of [
        [75, 6],
        [88, 8],
        [103, 11],
      ]) {
        for (let dx = (base - 51) * 0.24 + w * 0.64; dx < 34; dx += w) {
          const x = 30 + side * dx,
            y = base - dx * dx * 0.007;
          surface(
            x,
            y,
            w,
            w,
            (a, b) => box(a + side * (b - y) * 0.16, b, x, y, w * 0.41, w * 0.66, w * 0.2),
            M.Velvet,
            2,
            velvet,
          );
          slab(x + side * 0.5, y - w * 0.4, w * 0.35, 1, 0.7, M.Seam);
          bar(x - side * w * 0.4, y, x - side * w * 0.48, y + w * 0.5, 0.62, M.Metal);
          slab(x - side, y + w * 0.54, w * 0.4, 1, 0.7, M.Velvet);
        }
      }
    }
    oval(30, 83, 8, 2.2, M.Steel);
    slab(30, 77, 2, 5, 1, M.Metal);
    for (const sign of [-1, 1]) {
      bar(30, 79, 30 + sign * 5, 68, 0.8, M.Steel);
      bar(22, 73 + sign, 38, 60 + sign, 0.7, M.Metal);
    }
    oval(30, 66, 3, 3, M.Steel);
    char(30, 66, 'O', '#bbe6ff');
    for (const [x, y] of portraitHubs) oval(x, y, 4.8, 4.8, M.Metal);
    slab(10, 102, 9, 6, 1, M.Desk);
    for (const x of [6, 14]) {
      slab(x, 93, 3.5, 3.5, 0.5, M.Metal);
      glow(x, 93, 6, '#52cefe70');
      char(x, 93, '~^~', '#88f8ff');
    }
    for (let i = 0; i < 8; i++) char(3 + 2 * i, 99, i % 2 ? '#' : '+', i % 3 ? '#73dce8' : '#8cefbf');
    slab(47, 104, 11, 3, 1.5, M.Velvet);
  }
  function auditorium() {
    if (portrait) return portraitHall();
    for (let i = 0; i < COLS; i++) {
      const x = i + 0.5,
        floor = horizon(x),
        top = roof(x);
      const wave = 6 + 2 * Math.sin(x * 0.11) + 1.2 * Math.sin(x * 0.38) + 0.6 * Math.cos(x * 0.94);
      const height = floor - wave;
      ctx.fillStyle = '#080715';
      ctx.fillRect(i * unit, 0, unit, top * unit);
      for (let j = 0; j < ROWS; j++) {
        const y = 2 * j + 1,
          grain = BAYER[(i & 3) + 4 * (j & 3)];
        if (y < top) {
          if (top - y < 7) char(x, y, ':', '#292440');
        } else if (y < floor - wave) {
          const v = (y - top) / (floor - top);
          ctx.globalAlpha = 0.4;
          char(x, y, v + grain * 0.36 > 0.83 ? ':' : '.', ink(MATS[M.Dome], 0.27 + 0.63 * v));
          ctx.globalAlpha = 1;
        } else if (y < floor) {
          if (y - height < 2) {
            ctx.fillStyle = '#191329';
            ctx.fillRect(i * unit, height * unit, unit, (floor - height + 1) * unit);
            char(x, height, '~', '#bda1d2');
            char(x, height + 1.4, ':', '#836399');
            char(x, floor - 2 + Math.sin(x * 0.23), '~', '#5b447d');
          }
        } else {
          ctx.fillStyle = '#0e0b20';
          ctx.fillRect(i * unit, j * 2 * unit, unit, unit * 2);
          const aisle = Math.abs(x - 120) / (y - 38);
          char(
            x,
            y,
            Math.abs(aisle - 0.4) < 0.025 ? '/' : grain > 0 ? '.' : ':',
            ink(MATS[M.Carpet], aisle < 0.42 ? 0.95 : 0.53),
          );
        }
      }
    }
    for (let x = 1; x < 239; x += 0.9) {
      const y = roof(x);
      char(x, y, '.', '#ab93df');
      char(x, y + 1, '.', '#594c8c');
    }
    for (const side of [-1, 1]) {
      for (let y = 86; y < 132; y += 6) {
        const x = 120 + side * (y - 38) * 0.4;
        glow(x, y, 4, '#ff9e454a');
        char(x, y, '=', '#ffbd73');
      }
    }
    // Дуги кресел в перспективе, спинки развёрнуты к центру.
    for (const [base, w, count] of [
      [84, 11, 9],
      [96, 15, 7],
      [111, 20, 5],
      [132, 26, 4],
    ]) {
      for (const side of [-1, 1])
        for (let i = 0; i < count; i++) {
          const dx = (base - 38) * 0.43 + w * (i + 0.55);
          const x = 120 + side * dx,
            y = base - 14 * (dx / 120) ** 2;
          if (dx > 120 + w / 2) continue;
          const k = w / 20,
            skew = side * 0.21;
          const back = (u: number, v: number) => box(u - skew * (y - v), v, x, y, 8.5 * k, 10 * k, 3.3 * k);
          surface(x, y, 13 * k, 11 * k, back, M.Velvet, 4 * k, velvet);
          surface(
            x + skew * 5 * k,
            y - 5 * k,
            10 * k,
            4 * k,
            (u, v) => box(u, v, x + skew * 5 * k, y - 5 * k, 7 * k, 3 * k, 2 * k),
            M.Seam,
            2 * k,
            velvet,
          );
          for (const a of [-1, 1])
            bar(x + a * 8 * k, y + 3 * k, x + (a * 8 - side * 2) * k, y + 10 * k, 1.3 * k, M.Metal);
          slab(x - side * 2 * k, y + 8 * k, 7 * k, 2 * k, k, M.Velvet);
          for (let a = -7; a <= 7; a++) {
            const edge = y - 10 * k + 0.023 * a * a * k;
            char(x + (a + side * 1.7) * k, edge, '_', ink(MATS[M.Seam], 0.68 + 0.023 * a * -side));
          }
          for (let a = -4; a <= 4; a++) char(x + (a - side * 1.6) * k, y + 6 * k, '_', '#8569d8');
          char(x - side * 8 * k, y + 4 * k, '=', '#baa2fd');
        }
    }
    // Подиум и подвес в меридиональной плоскости.
    oval(120, 103, 20, 5, M.Metal);
    oval(120, 101, 17, 3, M.Steel);
    slab(120, 91, 6, 9, 2, M.Metal);
    for (const s of [-1, 1]) {
      bar(120 + s * 5, 95, 120 + s * 12, 73, 1.5, M.Steel);
      bar(120 + s * 12, 73, 120 + s * 7, 67, 1.4, M.Metal);
    }
    oval(120, 97, 10, 2, M.Metal);
    for (let i = -4; i <= 4; i += 2) for (let j = 0; j < 4; j++) char(120 + i, 89 + j * 2, '|', '#464479');
    for (let i = -1; i < 2; i++) char(120 + i * 1.5, 88, '-', '#82d5fe');
    for (let i = 0; i < 80; i++) {
      const a = (i * Math.PI) / 80;
      char(120 + 19 * Math.cos(a), 101 + 4 * Math.sin(a), '_', '#9285d2');
    }
    const axis = (s: number, b: number): P2 => [
      120 + s * Math.cos(latitude) + b * Math.sin(latitude),
      67 - s * Math.sin(latitude) + b * Math.cos(latitude),
    ];
    for (const sign of [-1, 1]) {
      bar(...axis(-21, 3 * sign), ...axis(21, 3 * sign), 0.9, M.Steel);
      for (let i = -18; i < 18; i += 6) bar(...axis(i, 3 * sign), ...axis(i + 6, -3 * sign), 0.62, M.Metal);
    }
    for (const [x, y] of hubs) {
      glow(x, y, 19, '#9b91ff60');
      oval(x, y, 10, 10, M.Metal);
      for (let i = 0; i < 80; i++) {
        const a = (i * Math.PI) / 40;
        char(x + 10 * Math.cos(a), y + 10 * Math.sin(a), '.', ink(MATS[M.Steel], 0.69 - 0.38 * Math.sin(a)));
      }
    }
    oval(120, 67, 7, 7, M.Steel);
    oval(120, 67, 5, 5, M.Desk);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      char(120 + 5 * Math.cos(a), 67 + 5 * Math.sin(a), 'o', '#c5c7fa');
    }
    for (let x = 116; x <= 124; x += 2) {
      char(x, 66, '|', '#8584c9');
      char(x, 68, '|', '#8584c9');
    }
    char(120, 67, 'O', '#ffffff');
    // Пульт лектора.
    slab(43, 122, 21, 10, 3, M.Desk);
    slab(43, 112, 23, 6, 2, M.Metal);
    for (const x of [32, 47]) {
      slab(x, 102, 7, 6, 1, M.Steel);
      slab(x, 102, 6, 5, 1, M.Desk);
      glow(x, 103, 13, '#3dcdff48');
      for (let i = -5; i <= 5; i++) {
        char(x + i, 102 + 2 * Math.sin(i * 1.4 + x), '~', '#95f3ff');
        char(x + i, 105, '_', '#418ea4');
      }
    }
    for (let i = 0; i < 18; i++)
      for (let j = 0; j < 3; j++)
        char(
          25 + i * 2,
          111 + j * 2,
          ['+', '=', '#'][j],
          ['#62dce8', '#71edbc', '#656fbb', '#383c76'][(i * 7 + j) % 4],
        );
    slab(190, 124, 25, 5, 4, M.Velvet);
    for (let i = -21; i <= 21; i++) char(190 + i, 126 - i * i * 0.003, '_', '#956ddd');
  }

  function cove() {
    if (portrait) {
      for (let i = 0; i < 60; i++) {
        if (i % 3 === 0) glow(i, 64, 9, '#ff85374a');
        char(i + 0.5, 64, '=', '#ffbd74');
      }
      return;
    }
    for (let i = 0; i < COLS; i++) {
      const y = horizon(i);
      if (i % 4 === 0) glow(i, y, 13, '#ff813639');
      char(i + 0.5, y, '=', ink(MATS[M.Cove], 1.2));
      char(i + 0.5, y + 1.7, '-', '#b56041');
    }
  }
  function lenses(angle: number) {
    if (portrait) {
      for (const [x, y] of portraitHubs) {
        for (let row = -1; row <= 1; row++)
          for (let j = 0; j < 10; j++) {
            const a = angle + (j * Math.PI) / 5 + row * 0.3;
            if (Math.cos(a) < 0) continue;
            const u = Math.sin(a) * (4 - Math.abs(row) * 0.7);
            const px = x + u * Math.sin(latitude) + row * 1.7,
              py = y + u * Math.cos(latitude) - row * 1.43;
            if (Math.abs(Math.sin(a)) < 0.33 && !row) glow(px, py, 4, '#afdcffac');
            char(px, py, Math.cos(a) > 0.83 ? 'O' : '+', '#e2eaff');
          }
      }
      return;
    }
    for (const [x, y] of hubs) {
      for (let row = -2; row <= 2; row++) {
        const v = row * 0.38,
          r = Math.sqrt(1 - v * v);
        for (let j = 0; j < 14; j++) {
          const a = angle + ((j + (row & 1) * 0.5) * Math.PI) / 7;
          const z = Math.cos(a) * r;
          if (z < 0) continue;
          const u = Math.sin(a) * r;
          const px = x + 9.6 * (u * Math.sin(latitude) + v * Math.cos(latitude));
          const py = y + 9.6 * (u * Math.cos(latitude) - v * Math.sin(latitude));
          const shine = Math.max(0, z * 0.89 - u * 0.45 - v * 0.1) ** 16;
          if (z > 0.35) {
            ctx.fillStyle = '#12112a';
            ctx.fillRect((px - 0.85) * unit, (py - 0.89) * unit, 1.7 * unit, 1.78 * unit);
          }
          if (shine > 0.23) glow(px, py, 5, '#86caff95');
          char(px, py, z > 0.78 ? 'O' : z > 0.32 ? 'o' : '.', ink(MATS[M.Lens], 0.55 + z * 0.62));
          if (shine > 0.5) {
            char(px, py, '+', '#fff');
            for (const side of [-1, 1]) {
              char(px + side, py, '-', '#dfeeff');
              char(px, py + side * 1.3, '|', '#e7faff');
            }
          }
        }
      }
    }
  }
  return { auditorium, cove, lenses };
}

function drawCat(ctx: Context, unit: number, pose: Pose, step: number) {
  const cat = makeCat(pose);
  const n = new Float32Array(3);
  for (let j = 49; j < ROWS; j += step)
    for (let i = 165; i < 215; i += step) {
      const [x, y] = toL(SEAT, i + 0.5, j * 2 + 1);
      const d = cat.tail(x, y) < 0.4 ? cat.tail : cat.paws(x, y) < 0.4 ? cat.paws : cat.body;
      if (d(x, y) > 0.4) continue;
      const [gx, gy, dist] = normal(d, x, y, 3, n, 0);
      const [m, k] =
        d === cat.body
          ? cat.mat(x, y)
          : d === cat.tail
            ? ([M.Fur, cat.stripe(x, y)] as const)
            : ([M.Cream, 1] as const);
      const light = (0.89 - 0.25 * n[0] - 0.32 * n[1] + 0.18 * n[2]) * k;
      const g =
        dist > -0.5
          ? edgeChar(gx, gy, dist, true)
          : RAMP[clamp(Math.round(light * 6 + BAYER[(i & 3) + (j & 3) * 4]), 1, 9)];
      ctx.fillStyle = ink(MATS[m], light * 0.32);
      ctx.fillRect(i * unit, j * 2 * unit, unit * step, unit * 2 * step);
      ctx.fillStyle = ink(MATS[m], light);
      ctx.fillText(g, (i + 0.5) * unit, (j * 2 + 1) * unit);
    }
}

export interface PlanetariumState {
  hatch: P2;
  sky: { color: RGB; strength: number };
  cove: { color: RGB; strength: number };
}
interface Props {
  close: () => void;
  roomVisible: React.RefObject<boolean>;
  ref?: React.Ref<PlanetariumState>;
}

export default function Planetarium({ close, roomVisible, ref }: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ pet(): void; stroke(): void } | null>(null);
  const light = useRef<PlanetariumState>({
    hatch: [0.5, roof(120) / H],
    sky: { color: MATS[M.Dome], strength: 1 },
    cove: { color: MATS[M.Cove], strength: 1 },
  });
  useImperativeHandle(ref, () => light.current, []);
  const [near, setNear] = useState(false);
  const [program, setProgram] = useState(0);
  const change = (step: number) => setProgram((p) => (p + step + programs.length) % programs.length);
  const view = useRef<View>({ near: false, program: 0, pointer: null });
  const redraw = useRef<() => void>(null);
  useLayoutEffect(() => {
    view.current = { near, program, pointer: null };
    redraw.current?.();
  }, [near, program]);
  const lastWheel = useRef(performance.now());
  useEffect(() => {
    const back = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      switch (event.key) {
        case 'Escape':
          if (!near) return;
          setNear(false);
          break;
        case '-':
        case '−':
          if (near) setNear(false);
          else close();
          break;
        case '+':
        case '=':
          setNear(true);
          break;
        case 'ArrowLeft':
          change(-1);
          break;
        case 'ArrowRight':
          change(1);
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      const now = performance.now();
      const elapsed = now - lastWheel.current;
      lastWheel.current = now;
      if (elapsed < 300 || Math.abs(event.deltaY) < 3) return;
      if (event.deltaY < 0) setNear(true);
      else if (near) setNear(false);
      else close();
    };
    document.addEventListener('keydown', back);
    document.addEventListener('wheel', wheel, { passive: true });
    return () => {
      document.removeEventListener('keydown', back);
      document.removeEventListener('wheel', wheel);
    };
  }, [near, close]);

  useEffect(() => {
    const canvas = cv.current!;
    const ctx = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let upx = 1,
      ch = 2,
      pu = 1,
      ps = 2,
      alive = true;
    const skyColor: RGB = [0.48, 0.46, 0.94];
    const S = document.createElement('canvas');
    const trim = document.createElement('canvas');
    let scene: ReturnType<typeof hall>;
    let sky: ReturnType<typeof makeSky>;
    let portrait = false;
    const build = () => {
      portrait = canvas.clientHeight > canvas.clientWidth;
      const cols = portrait ? 60 : WU;
      const rows = portrait ? 108 : H;
      canvas.dataset.columns = String(cols);
      light.current.hatch = [0.5, roof(120) / rows];
      // На телефонах с DPR 3 ограничиваем растеризацию слоёв, сохраняя ширину знаков в CSS.
      upx = clamp(Math.round((canvas.clientWidth * devicePixelRatio) / cols), 5, portrait ? 10 : 12);
      ch = upx * 2;
      pu = Math.max(1, Math.round(upx / 8));
      ps = 2 * pu;
      for (const layer of [canvas, S, trim]) {
        layer.width = upx * cols;
        layer.height = upx * rows;
        const c = layer.getContext('2d')!;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = 'bold ' + Math.round(upx * 1.65) + 'px Consolas, monospace';
      }
      hall(trim.getContext('2d')!, upx).cove();
      hall(S.getContext('2d')!, upx, trim.getContext('2d')!).auditorium();
      scene = hall(ctx, upx);
      sky = makeSky(ctx, upx, portrait ? portraitHubs : hubs, portrait);
    };
    let mood: Mood = 'sleep',
      moodUntil = 16;
    let lift = 1,
      eyes = 0,
      blinkAt = 0,
      peekUntil = 0,
      twitchAt = 0,
      twitchEar = 0,
      twitchUntil = 0,
      zAt = 0;
    let lastStroke = 0;
    const mouse = { x: -1, y: -1, at: 0 };
    const parts: Particle[] = [];
    let t0 = 0,
      last = 0,
      acc = 0,
      raf = 0,
      visible = true;

    const setMood = (m: Mood, dur: number, t: number) => {
      mood = m;
      moodUntil = t + dur;
    };

    const updateCat = (t: number, dt: number) => {
      if (t >= moodUntil) {
        if (mood === 'watch') setMood('drowsy', 3.8, t);
        else if (mood === 'drowsy') setMood('yawn', 1.8, t);
        else if (mood === 'yawn') setMood('sleep', rand(12, 20), t);
        else setMood('watch', rand(14, 22), t);
      }
      const targetLift = mood === 'sleep' ? 1 : mood === 'drowsy' ? 0.4 : mood === 'yawn' ? 0.15 : 0;
      lift += (targetLift - lift) * Math.min(1, dt * (mood === 'sleep' ? 0.9 : 2.5));
      let te = mood === 'watch' || mood === 'happy' ? 1 : mood === 'drowsy' ? 0.38 + 0.25 * Math.sin(t * 1.3) : 0;
      if (mood === 'sleep' && t < peekUntil) te = 0.4;
      if (mood === 'watch' && t > blinkAt) {
        if (t > blinkAt + 0.14) blinkAt = t + rand(2.5, 6);
        else te = 0;
      }
      eyes += (te - eyes) * Math.min(1, dt * (te < eyes ? 18 : 6));
      if (t > twitchAt) {
        twitchAt = t + rand(5, 11);
        twitchEar = Math.random() < 0.5 ? -1 : 1;
        twitchUntil = t + 0.28;
      }
      if (mood === 'sleep' && t > zAt) {
        zAt = t + 1.7;
        parts.push({ k: 'z', x: 0, y: 0, vx: 2.2, vy: -2.6, t0: t, life: 2.6, ch: 'z' });
      }
      for (let i = parts.length - 1; i >= 0; i--) if (t - parts[i].t0 > parts[i].life) parts.splice(i, 1);
    };
    const pose = (t: number): Pose => {
      const slow = mood === 'sleep';
      const br = Math.sin(t * (slow ? 1.25 : 1.75)) * (slow ? 1 : 0.6);
      const tw = t < twitchUntil ? Math.sin(((twitchUntil - t) / 0.28) * Math.PI) * 0.32 : 0;
      const flick =
        mood === 'happy'
          ? Math.sin(t * 7) * 0.9
          : slow
            ? Math.sin(t * 0.6) * 0.25
            : Math.sin(t * 1.7) * 0.45 + (Math.sin(t * 0.37) > 0.93 ? Math.sin(t * 9) * 0.5 : 0);
      return {
        hx: 60.2 + lift * 1.2,
        hy: 31.4 + lift * 3.3 + br * 0.15,
        br,
        earL: (twitchEar < 0 ? -tw : 0) - lift * 0.12,
        earR: (twitchEar > 0 ? tw : 0) + lift * 0.12,
        flick,
      };
    };

    const X = (x: number) => Math.round(x * upx);
    const Y = (y: number) => Math.round(y * upx);
    /* ── морда поверх символов: глаза, нос, рот и усы — мелкими пикселями ── */
    const PX = (x: number, y: number): P2 => {
      const [wx, wy] = toW(SEAT, x, y);
      return [Math.round(wx * upx), Math.round(wy * upx)];
    };
    // миндалина: шире посередине, острее к уголкам; top — отрезать всё выше (веко)
    const almond = (cx: number, cy: number, rx: number, ry: number, top = -Infinity) => {
      const n = Math.ceil(ry / pu);
      for (let j = -n; j <= n; j++) {
        const yy = j * pu;
        if (cy + yy < top) continue;
        const k = 1 - (yy * yy) / (ry * ry);
        if (k <= 0) continue;
        const hw = Math.max(pu, Math.round(rx * k ** 0.7));
        ctx.fillRect(Math.round(cx - hw), Math.round(cy + yy), hw * 2, pu);
      }
    };
    const ellPx = (cx: number, cy: number, rx: number, ry: number) => {
      const n = Math.ceil(ry / pu);
      for (let j = -n; j <= n; j++) {
        const yy = j * pu;
        const k = 1 - (yy * yy) / (ry * ry);
        if (k <= 0) continue;
        const hw = Math.max(pu, Math.round(rx * Math.sqrt(k)));
        ctx.fillRect(Math.round(cx - hw), Math.round(cy + yy), hw * 2, pu);
      }
    };
    const arcPx = (cx: number, cy: number, rx: number, h: number, up: boolean, w = pu) => {
      const n = Math.max(2, Math.round(rx / pu));
      for (let j = -n; j <= n; j++) {
        const k = j / n;
        const yy = Math.round((1 - k * k) * h) * (up ? -1 : 1);
        ctx.fillRect(Math.round(cx + j * pu), Math.round(cy + yy), pu, w);
      }
    };
    const face = (t: number, p: Pose, I: number) => {
      const { hx, hy } = p;
      const U = upx * SEAT.k; // пикселей устройства в единице кота
      const yawn = mood === 'yawn' ? Math.sin(clamp((moodUntil - t) / 1.8, 0, 1) * Math.PI) : 0;
      // глаза янтарно-зелёные; купол только чуть подкрашивает их
      const glow: RGB = [
        0.74 * 0.8 + skyColor[0] * 0.2,
        0.9 * 0.8 + skyColor[1] * 0.2,
        0.3 * 0.8 + skyColor[2] * 0.2,
      ];
      const gb = clamp(0.55 + 0.6 * I, 0, 1.1);
      const rgb = (c: RGB, k: number) => `rgb(${c.map((v) => Math.round(clamp(v * k, 0, 1) * 255))})`;
      // куда смотрит: на купол, а если мышь рядом — на неё
      const [hwx] = toW(SEAT, hx, hy);
      let gaze = -0.6;
      if (mouse.x >= 0 && t - mouse.at < 4) gaze = clamp((mouse.x - hwx) / 22, -1, 1) * 0.6;
      const happy = mood === 'happy';
      for (const [ex, ey, rx, ry] of eyeSpots(p)) {
        const [cx, cy] = PX(ex, ey);
        const RX = rx * U,
          RY = ry * U;
        // закрытые глаза — светлые дужки с тёмной каймой: «‿» во сне, «^» от удовольствия и при зевке
        if (happy || yawn > 0.2 || eyes < 0.12) {
          const up = happy || yawn > 0.2;
          const y = cy + (up ? RY * 0.3 : -RY * 0.1),
            h = RY * (up ? 0.6 : 0.45);
          const w = Math.max(2 * pu, Math.round(U / 3));
          ctx.fillStyle = '#140a0c';
          arcPx(cx, y - pu, RX * 1.1, h, up, w + 2 * pu);
          ctx.fillStyle = '#f3c08c';
          arcPx(cx, y, RX, h, up, w);
          continue;
        }
        const lidY = cy - RY + (1 - eyes) * RY * 2;
        // мягкое свечение в темноте
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, RX * 2.6);
        gr.addColorStop(0, `rgba(${glow.map((v) => Math.round(clamp(v, 0, 1) * 255))},${0.18 * eyes * gb})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(cx - RX * 2.6, cy - RX * 2.6, RX * 5.2, RX * 5.2);
        ctx.restore();
        // тонкая тёмная кайма, радужка: сверху в тени века, снизу светлее
        ctx.fillStyle = '#1a0c08';
        almond(cx, cy, RX + pu, RY + pu);
        ctx.fillStyle = rgb(glow, gb * 0.7);
        almond(cx, cy, RX, RY, lidY);
        ctx.fillStyle = rgb(glow, gb);
        almond(cx, cy + RY * 0.25, RX * 0.85, RY * 0.75, Math.max(lidY, cy - RY * 0.2));
        // зрачок — щёлка, в темноте шире
        ctx.fillStyle = '#0b0608';
        const pw = Math.max(pu * 2, Math.round(RX * (0.22 + 0.25 * clamp(1 - I, 0, 1))));
        const pcx = cx + gaze * RX * 0.45;
        for (let yy = -RY * 0.85; yy <= RY * 0.85; yy += pu) {
          if (cy + yy < lidY) continue;
          const w = Math.max(pu, Math.round(pw * Math.sqrt(1 - (yy / RY) ** 2)));
          ctx.fillRect(Math.round(pcx - w / 2), Math.round(cy + yy), w, pu);
        }
        // блики
        if (cy - RY * 0.45 >= lidY) {
          const s = Math.max(pu, Math.round(U * 0.22));
          ctx.fillStyle = '#fff';
          const glintX = Math.round(cx - RX * 0.45 + Math.sin(turn(t)) * RX * 0.2);
          const glintY = Math.round(cy - RY * 0.5);
          ctx.fillRect(glintX - s, glintY, 3 * s, s);
          ctx.fillRect(glintX, glintY - s, s, 3 * s);
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.fillRect(Math.round(cx + RX * 0.3), Math.round(cy + RY * 0.3), pu, pu);
        }
        if (eyes < 0.95) {
          ctx.fillStyle = '#f3c08c';
          ctx.fillRect(Math.round(cx - RX), Math.round(lidY - pu), Math.round(RX * 2), pu);
        }
      }
      // нос: розовый треугольник с бликом
      const [nx, ny] = PX(hx - 5.3, hy + 1.6);
      const nw = Math.round(1.3 * U),
        nh = Math.max(3 * pu, Math.round(0.8 * U));
      if (yawn > 0.05) {
        // зевок: светлый край, тёмная пасть, язык и два клычка
        const RX = 1.2 * U,
          RY = Math.max(pu, 1.5 * U * yawn);
        const my = ny + nh + RY;
        ctx.fillStyle = '#f3c08c';
        ellPx(nx, my, RX + pu, RY + pu);
        ctx.fillStyle = '#2c0812';
        ellPx(nx, my, RX, RY);
        ctx.fillStyle = '#ff7a8e';
        ellPx(nx, my + RY * 0.5, RX * 0.6, RY * 0.4);
        if (RY > 4 * pu) {
          const s = Math.max(pu, Math.round(U * 0.18));
          ctx.fillStyle = '#fff';
          ctx.fillRect(Math.round(nx - RX * 0.55), Math.round(my - RY + pu), s, s * 2);
          ctx.fillRect(Math.round(nx + RX * 0.55 - s), Math.round(my - RY + pu), s, s * 2);
        }
      } else {
        // рот буквой «ω»
        ctx.fillStyle = '#6b2e22';
        const my = ny + nh;
        const lw = Math.max(pu, Math.round(U / 8));
        ctx.fillRect(nx - Math.floor(lw / 2), my, lw, Math.round(U * 0.35));
        arcPx(nx - 0.42 * U, my + Math.round(U * 0.35), 0.42 * U, 0.3 * U, false, lw);
        arcPx(nx + 0.42 * U, my + Math.round(U * 0.35), 0.42 * U, 0.3 * U, false, lw);
      }
      for (let yy = 0; yy < nh; yy += pu) {
        const w = Math.max(pu, Math.round(nw * (1 - yy / nh)));
        ctx.fillStyle = yy < nh * 0.25 ? '#ffc6d2' : '#ff8fa3';
        ctx.fillRect(Math.round(nx - w / 2), ny + yy, w, pu);
      }
      // усы: тонкие, длинные, чуть провисают; на дальней щеке — покороче
      ctx.fillStyle = `rgba(250,242,255,${0.45 + 0.35 * Math.min(1, I)})`;
      const whisk = (x0: number, y0: number, len: number, dir: number) => {
        const [wx, wy] = PX(x0, y0);
        for (const a of [-0.2, 0, 0.2]) {
          const n = Math.round((len * U) / pu);
          for (let j = 0; j < n; j++) {
            const q = j / n;
            ctx.fillRect(
              wx + dir * j * pu,
              Math.round(wy + Math.tan(a) * j * pu + q * q * U * 0.7 + a * U * 1.4),
              pu,
              pu,
            );
          }
        }
      };
      whisk(hx - 6.6, hy + 2.8, 6.5, -1);
      whisk(hx + 4.2, hy + 3, 3.4, 1);
    };

    const particles = (t: number, p: Pose) => {
      for (const q of parts) {
        const a = (t - q.t0) / q.life;
        if (a < 0) continue;
        const alpha = a < 0.15 ? a / 0.15 : 1 - Math.max(0, a - 0.5) / 0.5;

        const bx = q.k === 'z' ? p.hx + 5.5 : p.hx - 1,
          by = q.k === 'z' ? p.hy - 9 : p.hy - 6.5;
        const [x, y] = toW(
          SEAT,
          bx + q.x + q.vx * (t - q.t0) + Math.sin((t - q.t0) * 3 + q.t0) * 0.7,
          by + q.y + q.vy * (t - q.t0),
        );
        ctx.globalAlpha = clamp(alpha, 0, 1);
        if (q.k === 'heart') {
          ctx.fillStyle = '#ff7ab8';
          HEART.forEach((row, j) => {
            for (let k = 0; k < row.length; k++)
              if (row[k] === 'X') ctx.fillRect(X(x) + k * ps, Y(y) + j * ps, ps, ps);
          });
        } else {
          ctx.fillStyle = q.k === 'z' ? '#d9cffd' : '#ffd0e4';
          const size = (q.k === 'z' ? ch * (0.8 + a * 0.7) : ch * 0.9) * SEAT.k;
          ctx.font = `${Math.round(size)}px DotGothic16, ui-monospace, monospace`;
          ctx.fillText(q.k === 'z' ? (a > 0.4 ? 'Z' : 'z') : q.ch, X(x), Y(y));
        }
      }
      ctx.globalAlpha = 1;
    };

    const frame = (t: number, dt: number) => {
      if (!still) updateCat(t, dt);
      const p = pose(t);
      const u = clamp(t / 3, 0, 1);
      const power = 1 - u * u * (3 - 2 * u);
      light.current.cove.strength = power;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const angle = turn(t);
      const illumination = sky(t, angle, power, view.current);
      light.current.sky = illumination;
      for (let i = 0; i < 3; i++) skyColor[i] = illumination.color[i] / 255;
      if (view.current.near) return;
      ctx.drawImage(S, 0, 0);
      if (power > 0) {
        ctx.globalAlpha = power;
        ctx.drawImage(trim, 0, 0);
        ctx.globalAlpha = 1;
      }
      scene.lenses(angle);
      ctx.save();
      if (portrait) {
        ctx.translate(47 * upx, 100 * upx);
        ctx.scale(0.44, 0.44);
        ctx.translate(-190 * upx, -119 * upx);
        ctx.font = 'bold ' + Math.round(upx * 3.65) + 'px Consolas, monospace';
      }
      drawCat(ctx, upx, p, portrait ? 2.27 : 1);
      if (portrait) ctx.font = 'bold ' + Math.round(upx * 1.65) + 'px Consolas, monospace';
      face(t, p, illumination.strength);
      particles(t, p);
      ctx.restore();
    };
    const flight = canvas.closest('dialog')?.querySelector('.saturn-approach')?.getAnimations()[0];
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // На пролёте оставляем первый кадр зала.
      if (!roomVisible.current || flight?.playState === 'running') return;
      if (!t0) t0 = now;
      acc += last ? Math.min(now - last, 100) : 33;
      last = now;
      if (acc < 40) return; // 25 кадров в секунду хватает
      acc %= 40;
      frame((now - t0) / 1000, 0.04);
    };
    const start = () => {
      if (!alive || raf || !visible || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const drawStill = () => frame(still ? 4 : 0, 0);

    api.current = {
      pet() {
        const t = still ? 5 : (performance.now() - t0) / 1000;
        if (still) {
          mood = 'happy';
          parts.length = 0;
          parts.push({ k: 'heart', x: -1, y: -4, vx: 0, vy: 0, t0: 3.6, life: 1.5, ch: '' });
          drawStill();
          return;
        }
        setMood('happy', 2.4, t);
        for (let j = 0; j < 3; j++)
          parts.push({
            k: 'heart',
            x: rand(-2, 3),
            y: rand(-1, 1),
            vx: rand(-0.6, 0.6),
            vy: rand(-4.5, -3),
            t0: t + j * 0.22,
            life: 1.5,
            ch: '',
          });
        parts.push({ k: 'purr', x: 9, y: 4, vx: 0.8, vy: -1.6, t0: t, life: 1.8, ch: 'мрр' });
      },
      stroke() {
        const t = (performance.now() - t0) / 1000;
        if (still || t - lastStroke < 0.6) return;
        lastStroke = t;
        if (mood === 'sleep') peekUntil = t + 1.4;
      },
    };
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      if (!r.width) return;
      mouse.x = ((e.clientX - r.left) / r.width) * COLS * SC;
      mouse.y = ((e.clientY - r.top) / r.height) * ROWS * 2 * SC;
      mouse.at = (performance.now() - t0) / 1000;
      // кот косится на курсор, только пока тот над сценой
      if (mouse.x < 0 || mouse.x > WU || mouse.y < 0 || mouse.y > ROWS * 2 * SC) mouse.x = -1;
    };
    const io = new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible) start();
      else stop();
    });
    const onVis = () => (document.hidden ? stop() : start());
    const onResize = () => {
      build();
      drawStill();
    };

    document.fonts
      .load('16px DotGothic16', '@#%*')
      .catch(() => {})
      .finally(() => {
        if (!alive) return;
        build();
        drawStill();
        if (still) redraw.current = drawStill;
        if (!still) {
          moodUntil = rand(12, 18);
          io.observe(canvas);
          start();
          window.addEventListener('pointermove', onMove, { passive: true });
          document.addEventListener('visibilitychange', onVis);
        }
        window.addEventListener('resize', onResize);
      });

    return () => {
      redraw.current = null;
      alive = false;
      stop();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <div className="pl-hall">
      <div
        className="pl-in"
        onPointerMove={(e) => {
          if (e.pointerType === 'touch') return;
          const r = e.currentTarget.getBoundingClientRect();
          const compact = r.height > r.width;
          const x = ((e.clientX - r.left) * (compact ? 60 : WU)) / r.width,
            y = ((e.clientY - r.top) * (compact ? 108 : H)) / r.height;
          view.current.pointer =
            near || (y > roof(compact ? x * 4 : x) && y < (compact ? 60 : horizon(x) - 6)) ? [x, y] : null;
          redraw.current?.();
        }}
        onPointerLeave={() => {
          view.current.pointer = null;
          redraw.current?.();
        }}
      >
        <canvas className="pl-cv" ref={cv} aria-hidden="true" />
        {!near && (
          <>
            <button
              type="button"
              className="pl-dome"
              aria-label="Рассмотреть купол"
              onClick={() => setNear(true)}
            />
            <button
              type="button"
              className="pl-cat"
              aria-label="Погладить кота"
              style={rect(...toW(SEAT, 50, 17), ...toW(SEAT, 97, 50))}
              onClick={() => api.current?.pet()}
              onPointerMove={() => api.current?.stroke()}
            />
          </>
        )}
      </div>
      <div className="pl-actions">
        <button className="btn btn-ghost btn-sm" onClick={close} autoFocus>
          <Icon name="arrow" /> К Сатурну
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => setNear((v) => !v)}>
          {near ? 'К залу' : 'Приблизить небо'}
        </button>
        <button className="btn btn-ghost btn-sm pl-program" onClick={() => change(1)}>
          <span aria-live="polite" aria-atomic="true">
            Программа: {programs[program]}
          </span>
        </button>
      </div>
    </div>
  );
}
