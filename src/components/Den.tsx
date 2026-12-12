import { useEffect, useRef, useState } from 'react';
import { link } from '../router.ts';
import { thumb } from '../lib/util.ts';

/** Комната на главной для телевизора: что показывать на канале. */
export interface Channel {
  id: string;
  title: string;
  video: string;
  videoId: string | null;
  playing: boolean;
  people: number;
}

/* Сцена на главной: тёмная комната, камин, старый телевизор на ножках, диван с большим рыжим котом и коврик.
   Всё, кроме экрана и кошачьих глаз, — символы пиксельного шрифта на сетке. Предметы заданы
   формулами расстояния до края; у каждой клетки есть материал и наклон поверхности, а символ и цвет
   получаются из того, сколько света до неё доходит. Света два: телевизор — его цвет средний цвет того,
   что сейчас на экране, поэтому комната окрашивается в цвет видео, — и тёплый мерцающий огонь в камине.
   На экране — живые комнаты, как каналы: превью ролика в пикселях с растром, раз в несколько секунд
   переключается через помехи; клик по экрану — войти в комнату, ручка справа — следующий канал.
   Никого нет — «нет сигнала». Кот смотрит телевизор, глаза светятся отражённым светом; потом клюёт носом,
   зевает и засыпает; просыпается от смены канала, если его погладить или потрогать. */

// координаты сцены — в «u», одинаковых по обеим осям: сцена WU × 64 u. Клетка сетки — SC u в ширину
// и вдвое больше в высоту; от размера клетки зависит, насколько крупные символы
const WU = 142;
const COLS = 150;
const SC = WU / COLS;
const ROWS = Math.ceil(64 / (2 * SC));
const N = COLS * ROWS;
const FLOOR = 51; // где стена встречается с полом

type P2 = [number, number];
// предметы заданы в своих координатах (пол там на 58), а в сцену группа попадает в масштабе k:
// точка a своих координат встаёт в точку w сцены. Диван с котом — крупным планом у зрителя,
// телевизор — у стены, поэтому его ножки выше на картинке, а подлокотник дивана его чуть заслоняет
interface Grp {
  a: P2;
  w: P2;
  k: number;
}
const FPG: Grp = { a: [0, 58], w: [4, FLOOR], k: 0.8 }; // камин — у стены, как телевизор
const TVG: Grp = { a: [2, 58], w: [34, FLOOR], k: 0.8 };
const SOG: Grp = { a: [101, 58], w: [138, 58], k: 1.3 };
const toW = (g: Grp, x: number, y: number): P2 => [g.w[0] + (x - g.a[0]) * g.k, g.w[1] + (y - g.a[1]) * g.k];
const toL = (g: Grp, x: number, y: number): P2 => [g.a[0] + (x - g.w[0]) / g.k, g.a[1] + (y - g.w[1]) / g.k];

// экран — ровно по клеткам, чтобы символы вокруг не залезали на картинку
const [sx0w, sy0w] = toW(TVG, 6, 17), [sx1w, sy1w] = toW(TVG, 31.5, 38.5);
const SX0 = Math.round(sx0w / SC), SX1 = Math.round(sx1w / SC), SY0 = Math.round(sy0w / (2 * SC)), SY1 = Math.round(sy1w / (2 * SC));
const SU = { x0: SX0 * SC, x1: SX1 * SC, y0: SY0 * 2 * SC, y1: SY1 * 2 * SC };
const LX = (SU.x0 + SU.x1) / 2; // свет — из середины экрана, чуть перед ним
const LY = (SU.y0 + SU.y1) / 2;
const LZ = 9;
const KNOB0 = { x: 37.8, y: 19, r: 2.6 }; // в координатах телевизора; повыше, чтобы не пряталась за подлокотник
const [kx, ky] = toW(TVG, KNOB0.x, KNOB0.y);
const KNOB = { x: kx, y: ky, r: KNOB0.r * TVG.k };
const SWITCH = 9; // с на канал
const STATIC = 0.45; // с помех при переключении

// без чёрточек и палочек: ими нарисованы края, а заливка должна читаться как свет, а не как линии
const RAMP = ' .,:;+x%#@';
const CHARS = RAMP + '_¯|/\\()';
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5);

type RGB = [number, number, number];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/* ───── формулы расстояния (отрицательное — внутри) ───── */
const box = (x: number, y: number, cx: number, cy: number, hx: number, hy: number, r: number) => {
  const qx = Math.abs(x - cx) - hx + r;
  const qy = Math.abs(y - cy) - hy + r;
  const mx = Math.max(qx, 0), my = Math.max(qy, 0);
  return Math.sqrt(mx * mx + my * my) + Math.min(Math.max(qx, qy), 0) - r;
};
const ell = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => {
  const px = (x - cx) / rx, py = (y - cy) / ry;
  // sqrt вместо hypot: кот считается попиксельно, hypot в разы медленнее
  const k0 = Math.sqrt(px * px + py * py);
  const k1 = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry));
  return k1 < 1e-6 ? -Math.min(rx, ry) : (k0 * (k0 - 1)) / k1;
};
const cap = (x: number, y: number, ax: number, ay: number, bx: number, by: number, ra: number, rb = ra) => {
  const pax = x - ax, pay = y - ay, bax = bx - ax, bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  const qx = pax - bax * h, qy = pay - bay * h;
  return Math.sqrt(qx * qx + qy * qy) - (ra + (rb - ra) * h);
};
const tri = (x: number, y: number, [ax, ay]: P2, [bx, by]: P2, [cx, cy]: P2) => {
  const e0x = bx - ax, e0y = by - ay, e1x = cx - bx, e1y = cy - by, e2x = ax - cx, e2y = ay - cy;
  const v0x = x - ax, v0y = y - ay, v1x = x - bx, v1y = y - by, v2x = x - cx, v2y = y - cy;
  const h0 = clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const h1 = clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const h2 = clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);
  const q0 = (v0x - e0x * h0) ** 2 + (v0y - e0y * h0) ** 2;
  const q1 = (v1x - e1x * h1) ** 2 + (v1y - e1y * h1) ** 2;
  const q2 = (v2x - e2x * h2) ** 2 + (v2y - e2y * h2) ** 2;
  const s = Math.sign(e0x * e2y - e0y * e2x);
  const s0 = s * (v0x * e0y - v0y * e0x), s1 = s * (v1x * e1y - v1y * e1x), s2 = s * (v2x * e2y - v2y * e2x);
  return -Math.sqrt(Math.min(q0, q1, q2)) * Math.sign(Math.min(s0, s1, s2));
};
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/* ───── материалы: цвет и насколько их освещает экран (корпус самого телевизора — почти нет) ───── */
const M = { Wall: 0, Floor: 1, Wood: 2, Panel: 3, Chrome: 4, Grille: 5, Screen: 6, Frame: 7, Cushion: 8, Base: 9, Leg: 10, Fur: 11, Cream: 12, Pink: 13, Rod: 14, Pillow: 15, Stone: 16, Brick: 17, Soot: 18, Rug: 19 } as const;
type M = (typeof M)[keyof typeof M];
const MATS: { c: RGB; tv: number }[] = [];
MATS[M.Wall] = { c: [0.42, 0.38, 0.58], tv: 0.3 };
MATS[M.Floor] = { c: [0.34, 0.26, 0.24], tv: 0.8 };
MATS[M.Wood] = { c: [0.66, 0.42, 0.24], tv: 0.12 };
MATS[M.Panel] = { c: [0.34, 0.33, 0.4], tv: 0.12 };
MATS[M.Chrome] = { c: [0.86, 0.86, 0.94], tv: 0.25 };
MATS[M.Grille] = { c: [0.5, 0.48, 0.56], tv: 0.12 };
MATS[M.Screen] = { c: [0, 0, 0], tv: 0 };
MATS[M.Frame] = { c: [0.38, 0.29, 0.66], tv: 1 };
MATS[M.Cushion] = { c: [0.54, 0.42, 0.9], tv: 1 };
MATS[M.Base] = { c: [0.3, 0.23, 0.54], tv: 1 };
MATS[M.Leg] = { c: [0.42, 0.29, 0.2], tv: 1 };
MATS[M.Fur] = { c: [1, 0.6, 0.27], tv: 1 };
MATS[M.Cream] = { c: [0.92, 0.82, 0.7], tv: 1 };
MATS[M.Pink] = { c: [1, 0.56, 0.64], tv: 1 };
MATS[M.Rod] = { c: [0.8, 0.8, 0.88], tv: 0.45 };
MATS[M.Pillow] = { c: [0.9, 0.52, 0.72], tv: 1 };
MATS[M.Stone] = { c: [0.8, 0.74, 0.68], tv: 0.8 };
MATS[M.Brick] = { c: [0.66, 0.3, 0.2], tv: 0.6 };
MATS[M.Soot] = { c: [0.36, 0.18, 0.13], tv: 0.2 };
MATS[M.Rug] = { c: [0.9, 0.44, 0.54], tv: 1 };

interface Obj {
  d: (x: number, y: number) => number;
  m: M;
  bevel: number; // насколько скруглена поверхность у края, u
  z: number;
  round?: boolean; // боковые края — скобками
  thin?: boolean; // тоньше клетки: символ только там, где линия проходит через середину клетки
  flat?: boolean; // лежит на полу: свет падает на него, как на пол
  mats?: (x: number, y: number) => M; // материал по месту: узор в несколько цветов без линий края между ними
  tex?: (x: number, y: number) => number;
}

const grain = (x: number, y: number) => 0.84 + 0.16 * Math.sin(y * 2.3 + 1.6 * Math.sin(x * 0.31));
const weave = (x: number, y: number) => ((Math.floor(x) + Math.floor(y / 2)) & 1 ? 1 : 0.9);
const slats = (_x: number, y: number) => (Math.floor(y) % 2 ? 1 : 0.35);
// бархат: ворс переливается полосами, поверх — клетка ткани
const velvet = (x: number, y: number) => (0.88 + 0.12 * Math.sin(x * 1.7 + 2 * Math.sin(y * 0.5))) * weave(x, y);
// спинка на пуговицах: ромбы стёжки, у пуговицы — ямка
const tufted = (x: number, y: number) => {
  const v = (y - 27) / 4, row = Math.round(v), off = row & 1 ? 0.5 : 0;
  const u = (x - 57) / 4.4 - off;
  const r = Math.hypot((u - Math.round(u)) * 4.4, (v - row) * 4);
  return (r < 0.6 ? 0.4 : r < 1.7 ? 0.72 + 0.16 * r : 1) * velvet(x, y);
};
// сиденье: светлый кант по переднему верхнему краю
const piped = (x: number, y: number) => (y < 41.5 ? 1.25 : 1) * velvet(x, y);
// юбка дивана в складку
const pleats = (x: number) => (Math.floor(x * 0.8) & 1 ? 1 : 0.78);
// подушка за спиной кота: он на неё откинулся, сверху она выглядывает над спиной; чуть наклонена
const PIL: P2 = [79, 27.8];
const pillow = (x: number, y: number) => {
  const c = Math.cos(0.1), s_ = Math.sin(0.1), dx = x - PIL[0], dy = y - PIL[1];
  return box(PIL[0] + dx * c + dy * s_, PIL[1] - dx * s_ + dy * c, PIL[0], PIL[1], 8.5, 5.6, 3.2);
};

// кирпич: ряды со сдвигом на полкирпича, швы темнее, кирпичи чуть разные
const brick = (x: number, y: number) => {
  const r = Math.floor(y / 2.4), u = x / 4.6 + (r & 1) * 0.5;
  if (y - r * 2.4 < 0.7 || u - Math.floor(u) < 0.12) return 0.5;
  return 0.86 + 0.14 * Math.sin(r * 7.1 + Math.floor(u) * 3.7);
};
const stone = (x: number, y: number) => 0.92 + 0.08 * Math.sin(x * 0.9 + 2.2 * Math.sin(y * 0.37));
// топка с аркой: прямоугольник снизу, полуэллипс сверху
const arch = (x: number, y: number, cx: number, hw: number, top: number, rh: number, bot: number) =>
  Math.min(box(x, y, cx, (top + rh + bot) / 2, hw, (bot - top - rh) / 2, 0), ell(x, y, cx, top + rh, hw, rh));
// где горит огонь — в координатах камина
const FIREBOX = { x0: 9.4, x1: 24.6, y0: 37, y1: 55.8 };

// группа предметов в своих координатах → в сцену
const grp = (g: Grp) => (o: Obj): Obj => {
  const L = (f: (x: number, y: number) => number) => (x: number, y: number) => f(...toL(g, x, y));
  return { ...o, d: (x, y) => L(o.d)(x, y) * g.k, bevel: o.bevel * g.k, tex: o.tex && L(o.tex) };
};

// предметы — от дальних к ближним; номер в массиве — порядок наложения
const TV: Obj[] = [
  {
    d: (x, y) => Math.min(cap(x, y, 21.6, 12.6, 10.6, 2.8, 0.2), cap(x, y, 24.4, 12.6, 36.8, 2.2, 0.2), ell(x, y, 10.6, 2.8, 0.8, 0.8), ell(x, y, 36.8, 2.2, 0.8, 0.8)),
    m: M.Rod,
    bevel: 0.5,
    z: -3,
    thin: true,
  },
  { d: (x, y) => ell(x, y, 23, 14, 5.4, 2.7), m: M.Panel, bevel: 2.2, z: -2, round: true },
  { d: (x, y) => box(x, y, 23, 50.9, 15.6, 0.7, 0.3), m: M.Wood, bevel: 0.5, z: -1.5 },
  { d: (x, y) => box(x, y, 22.5, 47.4, 11.5, 2.8, 0.6), m: M.Panel, bevel: 0.8, z: -1.2, tex: (_x, y) => (y > 46.6 && y < 47.6 ? 0.55 : 1) },
  { d: (x, y) => Math.min(cap(x, y, 9, 41, 6.6, 57.7, 0.8), cap(x, y, 37, 41, 39.4, 57.7, 0.8)), m: M.Leg, bevel: 0.6, z: -1 },
  { d: (x, y) => box(x, y, 23, 28, 20, 14, 2.4), m: M.Wood, bevel: 1.8, z: 0, tex: grain },
  { d: (x, y) => box(x, y, 37.8, 28, 3.9, 11.6, 1), m: M.Panel, bevel: 0.8, z: 0.5 },
  { d: (x, y) => ell(x, y, KNOB0.x, KNOB0.y, KNOB0.r, KNOB0.r), m: M.Chrome, bevel: 2.4, z: 1, round: true },
  { d: (x, y) => ell(x, y, 37.8, 28.4, 2.1, 2.1), m: M.Chrome, bevel: 2, z: 1, round: true },
  { d: (x, y) => box(x, y, 37.8, 35.5, 2.9, 2.7, 0.4), m: M.Grille, bevel: 0, z: 0.6, tex: slats },
];
const FIRE: Obj[] = [
  { d: (x, y) => box(x, y, 17, 41.5, 15.5, 15.5, 0.4), m: M.Stone, bevel: 0.8, z: 0, tex: stone },
  // пилястры по бокам и перемычка под полкой
  { d: (x, y) => Math.min(box(x, y, 4.2, 42, 2.7, 15, 0.6), box(x, y, 29.8, 42, 2.7, 15, 0.6)), m: M.Stone, bevel: 1.2, z: 0.3, round: true, tex: stone },
  { d: (x, y) => box(x, y, 17, 28.6, 12.8, 1.6, 0.3), m: M.Stone, bevel: 0.6, z: 0.3, tex: stone },
  { d: (x, y) => arch(x, y, 17, 9.8, 32.6, 4.6, 55.9), m: M.Brick, bevel: 0.4, z: 0.2, tex: brick },
  { d: (x, y) => arch(x, y, 17, 7.8, 35.2, 3.8, 55.9), m: M.Soot, bevel: 1.6, z: -1, tex: brick },
  { d: (x, y) => box(x, y, 17, 25.3, 18, 1.4, 0.4), m: M.Wood, bevel: 0.8, z: 1, tex: grain },
  { d: (x, y) => box(x, y, 17, 57.1, 18.4, 0.9, 0.3), m: M.Stone, bevel: 0.5, z: 1, tex: stone },
];
// овальный коврик: розовая кайма, кремовое поле, розовый медальон посередине
const RUG = { x: 50, y: 58, rx: 24, ry: 5.6 };
const rugR = (x: number, y: number) => Math.hypot((x - RUG.x) / RUG.rx, (y - RUG.y) / RUG.ry);
const RUGS: Obj[] = [
  {
    d: (x, y) => ell(x, y, RUG.x, RUG.y, RUG.rx, RUG.ry),
    m: M.Rug,
    mats: (x, y) => (rugR(x, y) > 0.8 || rugR(x, y) < 0.38 ? M.Rug : M.Cream),
    bevel: 0,
    z: 4,
    flat: true,
  },
];
const SOFA: Obj[] = [
  { d: (x, y) => box(x, y, 74.5, 34, 24, 13, 6), m: M.Frame, bevel: 5, z: -4, tex: velvet },
  { d: (x, y) => box(x, y, 64.4, 33.6, 9.7, 9.2, 4.4), m: M.Cushion, bevel: 4.5, z: -2, round: true, tex: tufted },
  { d: (x, y) => box(x, y, 84.6, 33.6, 9.7, 9.2, 4.4), m: M.Cushion, bevel: 4.5, z: -2, round: true, tex: tufted },
  // светлый кант по краю подушки
  { d: pillow, m: M.Pillow, bevel: 4, z: -1, round: true, tex: (x, y) => (pillow(x, y) > -0.7 ? 1.25 : 1) * velvet(x, y) },
  { d: (x, y) => box(x, y, 65, 45.2, 10.2, 4.6, 2.6), m: M.Cushion, bevel: 3, z: 0, round: true, tex: piped },
  { d: (x, y) => box(x, y, 85, 45.2, 10.2, 4.6, 2.6), m: M.Cushion, bevel: 3, z: 0, round: true, tex: piped },
  { d: (x, y) => box(x, y, 74.5, 51.6, 27, 2.8, 1.2), m: M.Base, bevel: 1.2, z: 0.5, tex: pleats },
  // точёные деревянные ножки: к полу тоньше
  { d: (x, y) => Math.min(cap(x, y, 51.4, 54.6, 52, 57.8, 1.3, 0.6), cap(x, y, 97.6, 54.6, 97, 57.8, 1.3, 0.6)), m: M.Leg, bevel: 0.8, z: 0 },
  // подлокотники с валиком сверху
  { d: (x, y) => box(x, y, 51, 43.4, 5, 10.8, 4), m: M.Cushion, bevel: 4.5, z: 1, round: true, tex: velvet },
  { d: (x, y) => box(x, y, 98, 43.4, 5, 10.8, 4), m: M.Cushion, bevel: 4.5, z: 1, round: true, tex: velvet },
  { d: (x, y) => Math.min(ell(x, y, 51, 32.4, 6.2, 3.2), ell(x, y, 98, 32.4, 6.2, 3.2)), m: M.Cushion, bevel: 3.2, z: 1.3, round: true, tex: velvet },
];
const SCENE: Obj[] = [
  { d: (_x, y) => FLOOR - y, m: M.Floor, bevel: 0, z: 4 },
  ...RUGS,
  ...FIRE.map(grp(FPG)),
  ...TV.map(grp(TVG)),
  { d: (x, y) => box(x, y, LX, LY, (SU.x1 - SU.x0) / 2, (SU.y1 - SU.y0) / 2, 0), m: M.Screen, bevel: 0, z: 0 },
  ...SOFA.map(grp(SOG)),
];
const SCREEN_ID = SCENE.findIndex((o) => o.m === M.Screen);
const SOFA_FROM = SCENE.findIndex((o) => o.m === M.Frame);
const [vx, vy] = toW(TVG, 30.2, 46.7);
const VCR = { x: vx, y: vy }; // табло видеомагнитофона
const [flx, fly] = toW(FPG, 17, 49);
const FL = { x: flx, y: fly, z: 7 }; // свет огня — из топки, чуть перед стеной
const FC: RGB = [1, 0.56, 0.24];
const FLUM = 0.2126 * FC[0] + 0.7152 * FC[1] + 0.0722 * FC[2];
// пламя: жар 0…36 → чёрный, тёмно-красный, оранжевый, жёлтый, почти белый
const FPAL = new Uint8ClampedArray(37 * 3);
for (let i = 0; i <= 36; i++) {
  const t = i / 36;
  FPAL[i * 3] = 255 * clamp(t * 2.8, 0, 1);
  FPAL[i * 3 + 1] = 255 * clamp((t - 0.28) * 1.7, 0, 1) ** 1.2;
  FPAL[i * 3 + 2] = 255 * clamp((t - 0.72) * 3.2, 0, 1);
}

/* ───── кот ───── */
interface Pose {
  hx: number; // центр головы
  hy: number;
  br: number; // дыхание −1…1
  earL: number; // подёргивание ушей, рад
  earR: number;
  flick: number; // кончик хвоста −1…1
}
// кот задан в координатах дивана; в сцену — через toW(SOG, …)
const CAT_BODY = 100, CAT_PAWS = 101, CAT_TAIL = 102;
const [cbx, cby0] = toW(SOG, 46, 16), [, cby1] = toW(SOG, 46, 54);
// клетки, где может оказаться кот (с запасом на тень справа от него)
const CB = { c0: Math.floor(cbx / SC), c1: COLS, r0: Math.floor(cby0 / (2 * SC)), r1: Math.ceil(cby1 / (2 * SC)) };

const rot = ([x, y]: P2, [ox, oy]: P2, a: number): P2 => {
  const c = Math.cos(a), s = Math.sin(a);
  return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c];
};
const shrink = (pts: P2[], k: number): P2[] => {
  const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
  return pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k + 0.5] as P2);
};

// глаза в координатах кота: центр и полуоси; дальний (левый) чуть меньше — голова повёрнута к телевизору
const eyeSpots = (p: Pose): [number, number, number, number][] => [
  [p.hx - 4.6, p.hy - 0.6, 1.45, 1.05],
  [p.hx + 1.1, p.hy - 0.9, 1.7, 1.2],
];

function makeCat(p: Pose) {
  const { hx, hy, br } = p;
  // тело — «батон» на сиденье, справа бедро; грудка под головой
  const by = 35.6 - br * 0.25, bry = 6.6 + br * 0.35;
  const ear = (a: P2, b: P2, c: P2, ang: number) => {
    const o: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return [a, rot(b, o, ang), rot(c, o, ang)] as P2[];
  };
  const eL = ear([hx - 7.4, hy - 2.6], [hx - 2.4, hy - 5.9], [hx - 6.8, hy - 11.4], p.earL);
  const eR = ear([hx + 1.8, hy - 6.1], [hx + 7, hy - 3.2], [hx + 6.2, hy - 11.8], p.earR);
  const iL = shrink(eL, 0.5);
  const iR = shrink(eR, 0.5);
  // круглая голова, внизу шире — пухлые щёки; морда повёрнута к телевизору, влево
  const head = (x: number, y: number) => smin(ell(x, y, hx, hy, 7.8, 6.6), ell(x, y, hx - 0.8, hy + 2.3, 7.4, 4.3), 2);
  const body = (x: number, y: number) => {
    let b = smin(ell(x, y, 77.5, by, 15.5 + br * 0.12, bry), ell(x, y, 88, 36.6 - br * 0.2, 6.6, 6.2), 3);
    b = smin(b, ell(x, y, 66.5, 37.5, 6, 5), 2.5);
    return Math.min(smin(b, head(x, y), 2.6), tri(x, y, eL[0], eL[1], eL[2]) - 0.5, tri(x, y, eR[0], eR[1], eR[2]) - 0.5);
  };
  // короткие лапки выглядывают из-под подбородка, задняя — из-под живота у бедра; к кончику чуть шире
  const paws = (x: number, y: number) =>
    Math.min(cap(x, y, 64.6, 41.8, 60.8, 42.1, 1.5, 1.8), cap(x, y, 67, 43, 63.2, 43.4, 1.45, 1.75), cap(x, y, 86.4, 42, 82.6, 43.1, 1.4, 1.7));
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
      const r0 = 2.15 - i * 0.14, r1 = 2.15 - (i + 1) * 0.14;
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
    if (inHead) return [M.Fur, y < hy - 2.4 && x > hx - 5.5 && x < hx + 4.5 && Math.sin((x - hx) * 2.2) > 0.3 ? 0.66 : 1];
    return [M.Fur, y > by + 3.5 ? 1 : stripe(x, y)];
  };
  return { body, paws, tail, mat, stripe, head };
}

/* нормаль поверхности: по наклону формулы, у края — вбок, к середине — на зрителя */
function normal(f: (x: number, y: number) => number, x: number, y: number, bevel: number, out: Float32Array, o: number) {
  const e = 0.3;
  const d = f(x, y);
  let gx = f(x + e, y) - f(x - e, y);
  let gy = f(x, y + e) - f(x, y - e);
  const gl = Math.hypot(gx, gy) || 1;
  gx /= gl;
  gy /= gl;
  let nx = 0, ny = 0, nz = 1;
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
  const ax = Math.abs(gx), ay = Math.abs(gy);
  if (ay > ax * 2.4) {
    const by = -gy * d;
    return by > 0.35 * SC ? '_' : by < -0.35 * SC ? '¯' : '-';
  }
  if (ax > ay * 2.4) return round ? (gx < 0 ? '(' : ')') : '|';
  return gx * gy > 0 ? '/' : '\\';
}

// пять точек клетки: середина и четыре к краям — по ним видно, проходит ли через клетку граница
const SAMPLE: P2[] = [
  [0, 0],
  [-0.42, 0],
  [0.42, 0],
  [0, -0.85],
  [0, 0.85],
];
const topStatic = (x: number, y: number) => {
  for (let i = SCENE.length - 1; i >= 0; i--) if (SCENE[i].d(x, y) < 0) return i;
  return -1;
};

// неподвижная часть сцены считается один раз
const S = (() => {
  const ids = new Int16Array(N * 5);
  const front = new Int16Array(N); // ближайший предмет в клетке
  const edge = new Int8Array(N); // номер символа края или −1
  const nrm = new Float32Array(N * 3);
  const mat = new Uint8Array(N);
  const tex = new Float32Array(N);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      const x = (c + 0.5) * SC, y = (r * 2 + 1) * SC;
      let f = -1, same = true;
      for (let s = 0; s < 5; s++) {
        const id = topStatic(x + SAMPLE[s][0] * SC, y + SAMPLE[s][1] * SC);
        ids[i * 5 + s] = id;
        if (id > f) f = id;
        if (s && id !== ids[i * 5]) same = false;
      }
      // тонкая линия задела клетку краем — пусть её нарисует соседняя, через которую она проходит
      if (f >= 0 && SCENE[f].thin && Math.abs(SCENE[f].d(x, y)) > 0.62 * SC) {
        f = -1;
        same = true;
        for (let s = 0; s < 5; s++) ids[i * 5 + s] = -1;
      }
      front[i] = f;
      edge[i] = -1;
      if (f < 0) {
        mat[i] = M.Wall;
        nrm[i * 3 + 2] = 1;
        tex[i] = 1;
        continue;
      }
      const o = SCENE[f];
      const [gx, gy, d] = normal(o.d, x, y, o.bevel, nrm, i * 3);
      if (!same && f !== SCREEN_ID) edge[i] = CHARS.indexOf(f === 0 ? '_' : edgeChar(gx, gy, d, !!o.round));
      const ci = ids[i * 5] < 0 ? f : ids[i * 5];
      mat[i] = SCENE[ci].mats?.(x, y) ?? SCENE[ci].m;
      tex[i] = SCENE[ci].tex?.(x, y) ?? 1;
    }
  return { ids, front, edge, nrm, mat, tex };
})();

/* ───── картинка на экране ───── */
const BARS: RGB[] = [
  [192, 192, 192],
  [192, 192, 0],
  [0, 192, 192],
  [0, 192, 0],
  [192, 0, 192],
  [192, 0, 0],
  [0, 0, 192],
];
const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];

const people = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'зритель' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'зрителя' : 'зрителей'}`;
const label = (c: Channel) => (c.video ? c.video : 'ждут, кто включит видео') + ' · ' + people(c.people);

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

export function Den({ channels }: { channels: Channel[] | null }) {
  const box_ = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const chans = useRef(channels);
  chans.current = channels;
  const api = useRef<{ next(): void; pet(): void; stroke(): void; hoverTv(on: boolean): void } | null>(null);
  const [u, setU] = useState(0); // css-пикселей в одном u
  const [cur, setCur] = useState<Channel | null>(null);

  useEffect(() => {
    const canvas = cv.current!;
    const host = box_.current!;
    const ctx = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let alive = true;
    let dpr = 1, cw = 6, ch = 12, pu = 1, upx = 5; // upx — пикселей устройства в одном u
    let atlas: HTMLCanvasElement;
    const colors = document.createElement('canvas');
    colors.width = COLS;
    colors.height = ROWS;
    const cctx = colors.getContext('2d')!;
    const cimg = cctx.createImageData(COLS, ROWS);
    const solid = document.createElement('canvas');
    solid.width = COLS;
    solid.height = ROWS;
    const sctx2 = solid.getContext('2d')!;
    const simg = sctx2.createImageData(COLS, ROWS);
    // экран: своя маленькая картинка, увеличивается без сглаживания
    const scr = document.createElement('canvas');
    const sx = scr.getContext('2d', { willReadFrequently: true })!;
    let sw = 0, sh = 0, ps = 2;
    let glass: HTMLCanvasElement; // растр, виньетка, блик и скруглённые углы поверх экрана
    // свечение экрана на стене — своим слоем, который гаснет к краям холста: телевизор у самого края,
    // и без этого свет обрезается ровной рамкой
    const glowCv = document.createElement('canvas');
    const gctx = glowCv.getContext('2d')!;
    const fade = document.createElement('canvas');
    // огонь: жар в клетках по 2 css-пикселя; снизу его подкладывают угли, вверх он поднимается, остывая и колыхаясь
    const fireCv = document.createElement('canvas');
    const fctx = fireCv.getContext('2d')!;
    let fimg = fctx.createImageData(1, 1);
    let heat = new Float32Array(1);
    let fw = 1, fh = 1, fireI = 1;

    // состояние кадра
    const glyph = new Int8Array(N);
    const ids5 = new Int16Array(5);
    const nrmBuf = new Float32Array(3);
    const tvC: RGB = [0.45, 0.42, 0.6]; // цвет света экрана, плавно догоняет tvT
    const tvT: RGB = [0.45, 0.42, 0.6];
    let tvI = 0; // яркость
    let idx = 0;
    let curId = '';
    let shown: Channel | null = null;
    let switchAt = 0, staticUntil = 0, osdUntil = 0;
    let kb = 0; // у каждого канала свой ход камеры по превью, пока ролик играет
    let mood: Mood = 'sleep', moodUntil = 0;
    let lift = 1, eyes = 0, blinkAt = 0, peekUntil = 0, twitchAt = 0, twitchEar = 0, twitchUntil = 0, zAt = 0;
    let hoverTv = false, lastStroke = 0, hadAny = false;
    const mouse = { x: -1, y: -1, at: 0 };
    const parts: Particle[] = [];
    const imgs = new Map<string, HTMLImageElement>();
    let t0 = 0, last = 0, acc = 0, raf = 0, visible = true, onAt = 0.5;
    let seen = false;

    const setMood = (m: Mood, dur: number, t: number) => {
      mood = m;
      moodUntil = t + dur;
    };
    const img = (id: string) => {
      let im = imgs.get(id);
      if (!im) {
        im = new Image();
        im.crossOrigin = 'anonymous';
        im.decoding = 'async';
        im.src = thumb(id);
        imgs.set(id, im);
      }
      return im.complete && im.naturalWidth ? im : null;
    };

    const build = () => {
      dpr = Math.min(3, window.devicePixelRatio || 1);
      const avail = host.clientWidth || 520;
      // высоту ограничивает CSS (max-height у .den): на первом экране под сценой ещё лента комнат
      const mh = parseFloat(getComputedStyle(host).maxHeight);
      const css = Math.min(avail / COLS, (Number.isFinite(mh) ? mh : window.innerHeight * 0.5) / (ROWS * 2), 6);
      cw = Math.max(2, Math.floor(css * dpr));
      ch = cw * 2;
      pu = Math.max(1, Math.round(dpr));
      canvas.width = COLS * cw;
      canvas.height = ROWS * ch;
      canvas.style.width = `${(COLS * cw) / dpr}px`;
      canvas.style.height = `${(ROWS * ch) / dpr}px`;
      atlas = document.createElement('canvas');
      atlas.width = cw * CHARS.length;
      atlas.height = ch;
      const a = atlas.getContext('2d')!;
      a.font = `${ch}px DotGothic16, ui-monospace, monospace`;
      a.textAlign = 'center';
      a.textBaseline = 'middle';
      a.fillStyle = '#fff';
      for (let i = 0; i < CHARS.length; i++) a.fillText(CHARS[i], i * cw + cw / 2, ch / 2 + Math.round(dpr));
      // экран: пиксель — 2 css-пикселя
      ps = Math.max(2, Math.round(2 * dpr));
      sw = Math.floor(((SX1 - SX0) * cw) / ps);
      sh = Math.floor(((SY1 - SY0) * ch) / ps);
      scr.width = sw;
      scr.height = sh;
      const W = (SX1 - SX0) * cw, H = (SY1 - SY0) * ch;
      glass = document.createElement('canvas');
      glass.width = W;
      glass.height = H;
      const g = glass.getContext('2d')!;
      for (let y = 0; y < H; y += ps) {
        g.fillStyle = 'rgba(0,0,0,0.26)';
        g.fillRect(0, y + ps - Math.max(1, Math.floor(ps / 2)), W, Math.max(1, Math.floor(ps / 2)));
      }
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.62)');
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
      const gl = g.createLinearGradient(0, 0, W * 0.6, H * 0.7);
      gl.addColorStop(0, 'rgba(255,255,255,0.13)');
      gl.addColorStop(0.45, 'rgba(255,255,255,0.03)');
      gl.addColorStop(0.46, 'rgba(255,255,255,0)');
      g.fillStyle = gl;
      g.fillRect(0, 0, W, H);
      // углы кинескопа: срезаем ступеньками
      g.fillStyle = '#060608';
      const rc = Math.round(cw * 1.4);
      for (let k = 0; k < rc; k += pu) {
        const wdt = Math.round(rc - Math.sqrt(rc * rc - (rc - k) ** 2));
        g.fillRect(0, k, wdt, pu);
        g.fillRect(W - wdt, k, wdt, pu);
        g.fillRect(0, H - k - pu, wdt, pu);
        g.fillRect(W - wdt, H - k - pu, wdt, pu);
      }
      upx = cw / SC;
      const [fx0, fy0] = toW(FPG, FIREBOX.x0, FIREBOX.y0), [fx1, fy1] = toW(FPG, FIREBOX.x1, FIREBOX.y1);
      fw = Math.max(8, Math.floor(((fx1 - fx0) * upx) / ps));
      fh = Math.max(8, Math.floor(((fy1 - fy0) * upx) / ps));
      fireCv.width = fw;
      fireCv.height = fh;
      fimg = fctx.createImageData(fw, fh);
      heat = new Float32Array(fw * fh);
      for (let j = 0; j < fh * 2; j++) fireStep(0);
      glowCv.width = fade.width = canvas.width;
      glowCv.height = fade.height = canvas.height;
      const fx = fade.getContext('2d')!;
      const FW = fade.width, FH = fade.height, m = Math.round(12 * upx);
      fx.fillStyle = '#fff';
      fx.fillRect(0, 0, FW, FH);
      fx.globalCompositeOperation = 'destination-out';
      for (const [x1, y1, x2, y2, rx, ry, rw, rh] of [
        [0, 0, m, 0, 0, 0, m, FH],
        [FW, 0, FW - m, 0, FW - m, 0, m, FH],
        [0, 0, 0, m, 0, 0, FW, m],
        [0, FH, 0, FH - m, 0, FH - m, FW, m],
      ]) {
        const lg = fx.createLinearGradient(x1, y1, x2, y2);
        lg.addColorStop(0, 'rgba(0,0,0,1)');
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        fx.fillStyle = lg;
        fx.fillRect(rx, ry, rw, rh);
      }
      setU(upx / dpr);
    };

    /* ── экран ── */
    let lumAvg = 0.4;
    const finishScreen = (dither: boolean, dim = 1) => {
      let d: ImageData;
      try {
        d = sx.getImageData(0, 0, sw, sh);
      } catch {
        // картинка без CORS испортила холст: цвет экрана не узнать, светим лавандовым
        tvT[0] = 0.5;
        tvT[1] = 0.45;
        tvT[2] = 0.7;
        lumAvg = 0.45;
        return;
      }
      const p = d.data;
      let r = 0, g = 0, b = 0;
      for (let y = 0, i = 0; y < sh; y++)
        for (let x = 0; x < sw; x++, i += 4) {
          if (dither) {
            const o = BAYER[(x & 3) + (y & 3) * 4] * 48;
            for (let k = 0; k < 3; k++) p[i + k] = clamp(Math.round((p[i + k] * 1.08 * dim + o) / 51) * 51, 0, 255);
          }
          r += p[i];
          g += p[i + 1];
          b += p[i + 2];
        }
      if (dither) sx.putImageData(d, 0, 0);
      const n = sw * sh * 255;
      tvT[0] = r / n;
      tvT[1] = g / n;
      tvT[2] = b / n;
      lumAvg = 0.3 * tvT[0] + 0.59 * tvT[1] + 0.11 * tvT[2];
    };
    const noise = (t: number) => {
      const d = sx.createImageData(sw, sh);
      const p = d.data;
      const band = ((t * 0.7) % 1.4) * sh;
      for (let y = 0, i = 0; y < sh; y++) {
        const k = Math.abs(y - band) < 3 ? 1.35 : 1;
        for (let x = 0; x < sw; x++, i += 4) {
          const v = Math.min(255, Math.random() * 230 * k);
          p[i] = p[i + 1] = p[i + 2] = v;
          p[i + 3] = 255;
        }
      }
      sx.putImageData(d, 0, 0);
      tvT[0] = tvT[1] = tvT[2] = 0.48;
      lumAvg = 0.48;
    };
    const bars = () => {
      const bw = sw / BARS.length;
      BARS.forEach((c, i) => {
        sx.fillStyle = `rgb(${c})`;
        sx.fillRect(Math.round(i * bw), 0, Math.ceil(bw), Math.round(sh * 0.72));
      });
      const rest = ['#1a2a8a', '#111', '#6b1f8a', '#111', '#1a8a8a', '#111', '#c0c0c0'];
      rest.forEach((c, i) => {
        sx.fillStyle = c;
        sx.fillRect(Math.round(i * bw), Math.round(sh * 0.72), Math.ceil(bw), sh);
      });
      finishScreen(false);
    };
    const screen = (t: number) => {
      const list = chans.current;
      const on = t - onAt;
      if (on < 0) {
        sx.fillStyle = '#000';
        sx.fillRect(0, 0, sw, sh);
        tvT[0] = tvT[1] = tvT[2] = 0;
        return 'off';
      }
      if (list === null || t < staticUntil) {
        noise(t);
        return 'static';
      }
      if (!list.length || !shown) {
        bars();
        return 'bars';
      }
      if (!shown.videoId) {
        sx.fillStyle = '#1c36c8';
        sx.fillRect(0, 0, sw, sh);
        finishScreen(false);
        return 'blue';
      }
      const im = img(shown.videoId);
      if (!im) {
        noise(t);
        return 'static';
      }
      // превью 16:9 — по высоте экрана, края срезаем; пока ролик играет, камера медленно плавает по кадру
      const go = shown.playing && !still;
      const z = go ? 1.1 + 0.06 * Math.sin(t * 0.21 + kb) : 1.04;
      const H = im.naturalHeight / z;
      const W = Math.min(im.naturalWidth / z, (H * sw) / sh);
      const cx = im.naturalWidth / 2 + (go ? 0.8 * Math.sin(t * 0.13 + kb * 1.7) : 0) * (im.naturalWidth - W) * 0.5;
      const cy = im.naturalHeight / 2 + (go ? 0.7 * Math.cos(t * 0.17 + kb * 0.9) : 0) * (im.naturalHeight - H) * 0.5;
      sx.imageSmoothingEnabled = true;
      sx.imageSmoothingQuality = 'high';
      sx.drawImage(im, cx - W / 2, cy - H / 2, W, H, 0, 0, sw, sh);
      finishScreen(true, shown.playing ? 1 : 0.8);
      return shown.playing ? 'play' : 'pause';
    };

    /* ── переключение каналов ── */
    const pick = (t: number, step: number) => {
      const list = chans.current ?? [];
      if (!list.length) {
        if (shown) (shown = null), setCur(null);
        return;
      }
      let i = list.findIndex((c) => c.id === curId);
      i = i < 0 ? 0 : (i + step + list.length) % list.length;
      const changed = list[i].id !== curId;
      idx = i;
      curId = list[i].id;
      if (changed || step) {
        if (!still) staticUntil = t + STATIC;
        osdUntil = t + STATIC + 3;
        switchAt = t + STATIC + SWITCH;
        kb = rand(0, 100);
        twitchAt = 0;
        // смена канала иногда будит кота
        if (mood === 'sleep' && seen && Math.random() < 0.4) setMood('watch', rand(12, 20), t);
      }
      seen = true;
      const c = list[i];
      if (!shown || shown.id !== c.id || shown.video !== c.video || shown.playing !== c.playing || shown.people !== c.people || shown.videoId !== c.videoId) {
        shown = c;
        setCur(c);
      }
    };

    /* ── кот ── */
    const updateCat = (t: number, dt: number) => {
      const any = !!chans.current?.length;
      // по телевизору пошли передачи — кот просыпается посмотреть; всё выключили — засыпает
      if (any && !hadAny && mood === 'sleep') setMood('watch', rand(14, 22), t);
      if (!any && mood !== 'happy' && mood !== 'sleep') setMood('sleep', 1e9, t);
      hadAny = any;
      if (t >= moodUntil) {
        if (mood === 'watch') setMood('drowsy', 3.8, t);
        else if (mood === 'drowsy') setMood('yawn', 1.8, t);
        else if (mood === 'yawn') setMood('sleep', rand(12, 20), t);
        else if (mood === 'happy') setMood(any ? 'watch' : 'sleep', any ? rand(10, 16) : 1e9, t);
        else setMood(any ? 'watch' : 'sleep', any ? rand(14, 22) : 1e9, t);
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

    /* ── символы и цвет каждой клетки ── */
    const shade = (t: number, cat: ReturnType<typeof makeCat>) => {
      // кот задан в координатах дивана; здесь нужна его форма в сцене — для тени на диване
      const W = (f: (x: number, y: number) => number) => (x: number, y: number) => f(...toL(SOG, x, y)) * SOG.k;
      const cBody = W(cat.body), cPaws = W(cat.paws), cTail = W(cat.tail);
      const parts3 = [cBody, cPaws, cTail];
      // кот освещён тёплым: экран только чуть подкрашивает его, иначе рыжий кот становится синим и грязным
      const warm: RGB = [0.15 * tvC[0] + 0.82, 0.15 * tvC[1] + 0.72, 0.15 * tvC[2] + 0.58];
      const fl = still ? 1 : 1 + 0.045 * Math.sin(t * 13.1) + 0.035 * Math.sin(t * 7.3 + 1) + 0.025 * Math.sin(t * 23.7 + 2);
      const I = tvI * fl;
      const G = 2.2 * I;
      const FG = 2.1 * fireI;
      const px = cimg.data, sp = simg.data;
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++) {
          const i = r * COLS + c;
          const x = (c + 0.5) * SC, y = (r * 2 + 1) * SC;
          let f = S.front[i];
          let e = S.edge[i];
          let m = S.mat[i] as M;
          let tex = S.tex[i];
          let nx = S.nrm[i * 3], ny = S.nrm[i * 3 + 1], nz = S.nrm[i * 3 + 2];
          let z = f >= 0 ? SCENE[f].z : -10;
          let shadow = 1, ao = 1, top = RAMP.length - 1;
          let inside = S.ids[i * 5] >= 0;
          let hit = false;
          if (c >= CB.c0 && c < CB.c1 && r >= CB.r0 && r < CB.r1) {
            let same = true, ff = -1;
            for (let s = 0; s < 5; s++) {
              const qx = x + SAMPLE[s][0] * SC, qy = y + SAMPLE[s][1] * SC;
              let id = S.ids[i * 5 + s];
              if (cTail(qx, qy) < 0) id = CAT_TAIL;
              else if (cPaws(qx, qy) < 0) id = CAT_PAWS;
              else if (cBody(qx, qy) < 0) id = CAT_BODY;
              if (id >= CAT_BODY) hit = true;
              ids5[s] = id;
              if (id > ff) ff = id;
              if (s && id !== ids5[0]) same = false;
            }
            if (hit) {
              f = ff;
              const [gx, gy, d] = normal(parts3[f - CAT_BODY], x, y, (f === CAT_BODY ? 7 : 2.2) * SOG.k, nrmBuf, 0);
              nx = nrmBuf[0];
              ny = nrmBuf[1];
              nz = nrmBuf[2];
              z = 3;
              inside = true;
              e = same ? -1 : CHARS.indexOf(edgeChar(gx, gy, d, true));
              // узор меха — в координатах кота
              const [cx_, cy_] = toL(SOG, x, y);
              const cid = ids5[0];
              if (f === CAT_BODY && cid === CAT_BODY) {
                [m, tex] = cat.mat(cx_, cy_);
                // на морде символы реже — глаза, нос и усы должны читаться
                if (cat.head(cx_, cy_) < -0.6) top = 6;
              } else if (f === CAT_PAWS) (m = M.Cream), (tex = 1);
              else if (f === CAT_TAIL) (m = M.Fur), (tex = cid === CAT_TAIL ? cat.stripe(cx_ * 1.4, cy_) : 1);
              else if (cid < CAT_BODY) (m = M.Fur), (tex = 1); // край кота поверх дивана: цвет — кота
              else [m, tex] = cat.mat(cx_, cy_);
            }
          }
          if (!hit && f >= SOFA_FROM && c >= CB.c0 && c < CB.c1 && r >= CB.r0 && r < CB.r1) {
            // диван рядом с котом темнее, а справа от него — тень от экрана
            const dc = Math.min(cBody(x, y), cPaws(x, y), cTail(x, y));
            ao = 0.55 + 0.45 * clamp(dc / 5, 0, 1);
            const lx = LX - x, ly = LY - y, ll = Math.hypot(lx, ly);
            const sx_ = x + (lx / ll) * 3.2 * SOG.k, sy_ = y + (ly / ll) * 3.2 * SOG.k;
            const ds = Math.min(cBody(sx_, sy_), cTail(sx_, sy_));
            shadow = ds < 0 ? 0.3 : ds < 1.2 * SOG.k ? 0.6 : 1;
          }
          const mt = MATS[m];
          // свет экрана: ближе и «лицом» к нему — ярче
          let lx = LX - x, ly = LY - y, lz = LZ - z;
          const dist = Math.hypot(lx, ly, lz);
          lx /= dist;
          ly /= dist;
          lz /= dist;
          if (f === 0 || SCENE[f]?.flat) (nx = 0), (ny = -0.94), (nz = 0.34);
          // отсвет на стене и полу гаснет к краям холста, иначе обрывается ровной рамкой
          const edgeFade = clamp(x / 16, 0, 1) * clamp((WU - x) / 16, 0, 1) * clamp(y / 12, 0, 1) * clamp((64 - y) / 8, 0, 1);
          // отсвет экрана — круглым ореолом вокруг телевизора, а не прямоугольником во всю стену
          const tvFade = edgeFade * clamp(1.6 - Math.hypot((LX - x) / 1.3, LY - y) / 24, 0, 1);
          const lam = Math.max(0, nx * lx + ny * ly + nz * lz);
          const fall = (G * mt.tv * shadow) / (1 + (dist / 50) ** 2);
          // огонь: тёплый, гаснет быстрее экрана — ярко у камина, мягко на диване и коте
          const fx = FL.x - x, fy = FL.y - y, fz = FL.z - z, fd = Math.hypot(fx, fy, fz) || 1;
          const kF = m === M.Screen ? 0 : ((Math.max(0, (nx * fx + ny * fy + nz * fz) / fd) * FG) / (1 + (fd / 26) ** 2)) * (hit ? 1 : shadow);
          // слабый лунный свет сверху справа и темнота комнаты
          const moon = Math.max(0, nx * 0.45 - ny * 0.55 + nz * 0.62) * 0.55;
          const k = lam * fall;
          const lc = hit ? warm : tvC;
          // кот — главный: светлее остального и с мягким светом спереди-сверху, чтобы читался весь, а не только бок к экрану
          // темнота комнаты и луна холодные, но на коте — нейтральные: иначе рыжий и кремовый уходят в лиловый
          const fill = (hit ? 0.42 * nz + 0.3 * Math.max(0, -ny) : f >= SOFA_FROM ? 0.3 * nz + 0.3 * Math.max(0, -ny) : 0) * Math.min(1, I);
          // заполняющий свет — нейтральный: от синего экрана ткань дивана тёмная и без объёма
          const fc: RGB = hit ? lc : [0.78, 0.74, 0.86];
          // диван тоже чуть светлее комнаты: иначе в темноте не видно ни пуговиц, ни валиков
          const sofa = !hit && f >= SOFA_FROM ? 1.7 : 1;
          const [aR, aG, aB] = hit ? [0.22, 0.19, 0.16] : [0.1 * sofa, 0.09 * sofa, 0.15 * sofa];
          const [mR, mG, mB] = hit ? [0.2, 0.2, 0.2] : [0.17 * sofa, 0.18 * sofa, 0.3 * sofa];
          const R = mt.c[0] * (aR + lc[0] * k + FC[0] * kF + fc[0] * fill + mR * moon) * ao * tex;
          const Gc = mt.c[1] * (aG + lc[1] * k + FC[1] * kF + fc[1] * fill + mG * moon) * ao * tex;
          const B = mt.c[2] * (aB + lc[2] * k + FC[2] * kF + fc[2] * fill + mB * moon) * ao * tex;
          const lum = 0.2126 * R + 0.7152 * Gc + 0.0722 * B;
          let v = clamp(lum / 0.42, 0, 1);
          let g = 0;
          const dith = BAYER[(c & 3) + (r & 3) * 4];
          if (f === SCREEN_ID && e < 0) g = 0;
          else if (e >= 0) {
            g = e;
            v = Math.max(0.3, v + 0.2);
          } else {
            g = clamp(Math.round(v * (RAMP.length - 1) + dith * 0.95), 0, top);
            // стена почти пустая: только отсвет вокруг телевизора и камина; у предметов внутри всегда есть символ
            // огонь у самого края холста: его отсвет — круглый ореол, который гаснет раньше, чем дойдёт до края
            const halo = clamp(1 - Math.hypot(fx, fy) / 24, 0, 1);
            const wF = ((FLUM * kF) / 0.42) * edgeFade * halo * halo;
            if (f < 0) {
              const w = (((0.2126 * tvC[0] * mt.c[0] + 0.7152 * tvC[1] * mt.c[1] + 0.0722 * tvC[2] * mt.c[2]) * k) / 0.42) * tvFade + wF * 0.4;
              g = w + dith * 0.12 > 0.12 ? 1 : 0;
            } else if (f === 0 && e < 0) {
              const w = (((0.2126 * tvC[0] + 0.7152 * tvC[1] + 0.0722 * tvC[2]) * k * 0.3) / 0.42) * tvFade + wF * 0.3 + dith * 0.12;
              g = w > 0.24 ? 2 : w > 0.13 ? 1 : 0;
            }
            else g = Math.max(1, g);
          }
          glyph[i] = g;
          const mx = Math.max(R, Gc, B, 1e-4);
          const br = 0.2 + 0.8 * Math.min(1, v * 1.12);
          px[i * 4] = Math.round((R / mx) * br * 255);
          px[i * 4 + 1] = Math.round((Gc / mx) * br * 255);
          px[i * 4 + 2] = Math.round((B / mx) * br * 255);
          px[i * 4 + 3] = 255;
          // предметы непрозрачные: за ними не видно ни звёзд, ни свечения на стене
          sp[i * 4] = 10;
          sp[i * 4 + 1] = 10;
          sp[i * 4 + 2] = 12;
          sp[i * 4 + 3] = inside && f !== 0 && f !== SCREEN_ID ? 255 : 0;
        }
      cctx.putImageData(cimg, 0, 0);
      sctx2.putImageData(simg, 0, 0);
      return I;
    };

    /* ── из координат сцены в пиксели холста ── */
    const X = (x: number) => Math.round(x * upx);
    const Y = (y: number) => Math.round(y * upx);
    /* ── морда поверх символов: глаза, нос, рот и усы — мелкими пикселями ── */
    const PX = (x: number, y: number): P2 => {
      const [wx, wy] = toW(SOG, x, y);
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
      const U = upx * SOG.k; // пикселей устройства в единице кота
      const yawn = mood === 'yawn' ? Math.sin(clamp((moodUntil - t) / 1.8, 0, 1) * Math.PI) : 0;
      // глаза янтарно-зелёные; экран только чуть подкрашивает их
      const glow: RGB = [0.74 * 0.8 + tvC[0] * 0.2, 0.9 * 0.8 + tvC[1] * 0.2, 0.3 * 0.8 + tvC[2] * 0.2];
      const gb = clamp(0.55 + 0.6 * I, 0, 1.1);
      const rgb = (c: RGB, k: number) => `rgb(${c.map((v) => Math.round(clamp(v * k, 0, 1) * 255))})`;
      // куда смотрит: на экран, а если мышь рядом — на неё
      const [hwx] = toW(SOG, hx, hy);
      let gaze = -0.6;
      if (mouse.x >= 0 && t - mouse.at < 4) gaze = clamp((mouse.x - hwx) / 22, -1, 1) * 0.6;
      const happy = mood === 'happy';
      for (const [ex, ey, rx, ry] of eyeSpots(p)) {
        const [cx, cy] = PX(ex, ey);
        const RX = rx * U, RY = ry * U;
        // закрытые глаза — светлые дужки с тёмной каймой: «‿» во сне, «^» от удовольствия и при зевке
        if (happy || yawn > 0.2 || eyes < 0.12) {
          const up = happy || yawn > 0.2;
          const y = cy + (up ? RY * 0.3 : -RY * 0.1), h = RY * (up ? 0.6 : 0.45);
          const w = Math.max(2 * pu, Math.round(U / 4));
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
          ctx.fillRect(Math.round(cx - RX * 0.45), Math.round(cy - RY * 0.5), s, s);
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
      const nw = Math.round(1.3 * U), nh = Math.max(3 * pu, Math.round(0.8 * U));
      if (yawn > 0.05) {
        // зевок: светлый край, тёмная пасть, язык и два клычка
        const RX = 1.2 * U, RY = Math.max(pu, 1.5 * U * yawn);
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
            ctx.fillRect(wx + dir * j * pu, Math.round(wy + Math.tan(a) * j * pu + q * q * U * 0.7 + a * U * 1.4), pu, pu);
          }
        }
      };
      whisk(hx - 6.6, hy + 2.8, 6.5, -1);
      whisk(hx + 4.2, hy + 3, 3.4, 1);
    };

    const particles = (t: number, p: Pose) => {
      for (const q of parts) {
        const a = (t - q.t0) / q.life;
        const alpha = a < 0.15 ? a / 0.15 : 1 - Math.max(0, a - 0.5) / 0.5;
        // кот крупный и голова под самым верхом сцены: сердечки — с макушки, иначе сразу улетают за край
        const bx = q.k === 'z' ? p.hx + 5.5 : p.hx - 1, by = q.k === 'z' ? p.hy - 9 : p.hy - 6.5;
        const [x, y] = toW(SOG, bx + q.x + q.vx * (t - q.t0) + Math.sin((t - q.t0) * 3 + q.t0) * 0.7, by + q.y + q.vy * (t - q.t0));
        ctx.globalAlpha = clamp(alpha, 0, 1);
        if (q.k === 'heart') {
          ctx.fillStyle = '#ff7ab8';
          HEART.forEach((row, j) => {
            for (let k = 0; k < row.length; k++) if (row[k] === 'X') ctx.fillRect(X(x) + k * ps, Y(y) + j * ps, ps, ps);
          });
        } else {
          ctx.fillStyle = q.k === 'z' ? '#d9cffd' : '#ffd0e4';
          const size = (q.k === 'z' ? ch * (0.8 + a * 0.7) : ch * 0.9) * SOG.k;
          ctx.font = `${Math.round(size)}px DotGothic16, ui-monospace, monospace`;
          ctx.fillText(q.k === 'z' ? (a > 0.4 ? 'Z' : 'z') : q.ch, X(x), Y(y));
        }
      }
      ctx.globalAlpha = 1;
    };

    /* ── камин ── */
    // жар поднимается на строку вверх, остывает на случайную долю и сносится вбок — так и колышутся языки
    function fireStep(t: number) {
      const w = fw, h = fh, H = heat;
      for (let x = 0; x < w; x++) {
        // угли под поленьями: горячее посередине, по краям гаснут
        const q = 1 - Math.abs((x + 0.5) / w - 0.5) * 2.15;
        H[(h - 1) * w + x] = q > 0 ? 36 * Math.min(1, Math.sqrt(q) * (0.75 + Math.random() * 0.4)) : 0;
      }
      const decay = (36 / (h * 0.7)) * 2; // в среднем пламя достаёт до 70% топки
      const wind = 0.35 * Math.sin(t * 0.8) + 0.25 * Math.sin(t * 2.3);
      for (let y = 0; y < h - 1; y++)
        for (let x = 0; x < w; x++) {
          const dx = Math.round(Math.random() * 2.4 - 1.2 + wind);
          const dst = y * w + clamp(x + dx, 0, w - 1);
          H[dst] = Math.max(0, H[(y + 1) * w + x] - Math.random() * decay);
        }
    }
    const fire = (t: number) => {
      const [x0w, y0w] = toW(FPG, FIREBOX.x0, FIREBOX.y0), [x1w, y1w] = toW(FPG, FIREBOX.x1, FIREBOX.y1);
      const W = X(x1w) - X(x0w), H = Y(y1w) - Y(y0w);
      const ox = X(x0w) + Math.floor((W - fw * ps) / 2), oy = Y(y1w) - fh * ps;
      const p = fimg.data;
      for (let i = 0; i < fw * fh; i++) {
        const v = Math.min(36, heat[i] | 0) * 3;
        p[i * 4] = FPAL[v];
        p[i * 4 + 1] = FPAL[v + 1];
        p[i * 4 + 2] = FPAL[v + 2];
        p[i * 4 + 3] = 255;
      }
      fctx.putImageData(fimg, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(fireCv, ox, oy, fw * ps, fh * ps);
      ctx.globalCompositeOperation = 'source-over';
      // поленья крест-накрест поверх основания пламени: тёмные, сверху подсвечены, в трещинах тлеют угли
      const LOGS: [number, number, number, number, number][] = [
        [11, 54.6, 23.4, 53.2, 1.35],
        [10.6, 53, 23, 54.9, 1.25],
      ];
      const [lx0, ly0] = toW(FPG, 10, 51), [lx1, ly1] = toW(FPG, 24.6, 56.4);
      for (let py = Y(ly0); py < Y(ly1); py += pu)
        for (let px = X(lx0); px < X(lx1); px += pu) {
          const [lx, ly] = toL(FPG, px / upx, py / upx);
          // ближнее полено — последнее, в которое попали
          let j = -1;
          for (let k = 0; k < LOGS.length; k++) if (cap(lx, ly, ...LOGS[k]) < 0) j = k;
          if (j < 0) continue;
          const top = cap(lx, ly - 0.7, ...LOGS[j]) > 0;
          const hsh = Math.sin(Math.floor(px / (pu * 2)) * 12.9898 + Math.floor(py / (pu * 2)) * 78.233) * 43758.5453;
          const n = hsh - Math.floor(hsh);
          const ember = 0.5 + 0.5 * Math.sin(t * 3 + n * 40);
          ctx.fillStyle = top ? '#b8561f' : n > 0.86 ? (ember > 0.5 ? '#ffb347' : '#ff5a1a') : n > 0.6 ? '#3a1c10' : '#2b140c';
          ctx.fillRect(px, py, pu, pu);
        }
      // свечение огня поверх топки и камня вокруг
      const cx = X(FL.x), cy = Y(FL.y), rr = 16 * upx;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
      g.addColorStop(0, `rgba(255,140,50,${0.3 * fireI})`);
      g.addColorStop(0.4, `rgba(255,110,40,${0.1 * fireI})`);
      g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
      ctx.globalCompositeOperation = 'source-over';
    };

    /* ── видеомагнитофон: зелёные 12:00 мигают, как у всех, кто так и не настроил часы ── */
    const DIG: Record<string, string> = { 1: '010110010010111', 2: '111001111100111', 0: '111101101101111', ':': '000010000010000' };
    const vcr = (t: number) => {
      if (!still && Math.floor(t * 1.25) % 2) return;
      const s = Math.max(1, Math.round((upx * TVG.k) / 5)) * pu;
      ctx.fillStyle = '#5dff8a';
      let x = X(VCR.x);
      const y = Y(VCR.y) - s * 2;
      for (const c of '12:00') {
        const b = DIG[c];
        for (let j = 0; j < 15; j++) if (b[j] === '1') ctx.fillRect(x + (j % 3) * s, y + Math.floor(j / 3) * s, s, s);
        x += (c === ':' ? 3 : 4) * s;
      }
    };

    /* ── надписи на экране ── */
    const osd = (t: number, mode: string) => {
      const x0 = SX0 * cw, y0 = SY0 * ch, W = (SX1 - SX0) * cw, H = (SY1 - SY0) * ch;
      const fs = Math.round(ch * 0.9);
      ctx.font = `${fs}px DotGothic16, ui-monospace, monospace`;
      ctx.textBaseline = 'top';
      const txt = (s: string, x: number, y: number, c: string) => {
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillText(s, x + pu, y + pu);
        ctx.fillStyle = c;
        ctx.fillText(s, x, y);
      };
      const pad = Math.round(cw * 1.4);
      if (mode === 'bars' || mode === 'blue') {
        const s = mode === 'bars' ? 'НЕТ СИГНАЛА' : 'ЖДУТ ВИДЕО';
        const tw = ctx.measureText(s).width;
        ctx.fillStyle = 'rgba(0,0,0,0.82)';
        ctx.fillRect(Math.round(x0 + W / 2 - tw / 2 - pad), Math.round(y0 + H / 2 - fs * 0.9), Math.round(tw + pad * 2), Math.round(fs * 1.8));
        if (mode === 'blue' || Math.floor(t * 1.6) % 2 === 0 || still) txt(s, Math.round(x0 + W / 2 - tw / 2), Math.round(y0 + H / 2 - fs / 2), '#f2f2f2');
      }
      if (!shown || mode === 'off') return;
      if (t < osdUntil || hoverTv) txt(`CH ${String(idx + 1).padStart(2, '0')}`, x0 + pad, y0 + pad, '#7dff8a');
      if (mode === 'pause') {
        ctx.fillStyle = '#7dff8a';
        const bw = Math.max(2 * pu, Math.round(cw * 0.6)), bh = Math.round(fs * 0.9);
        ctx.fillRect(x0 + W - pad - bw * 3, y0 + pad, bw, bh);
        ctx.fillRect(x0 + W - pad - bw, y0 + pad, bw, bh);
      }
      if (mode === 'static') return;
      // бегущая строка внизу: что смотрят и сколько людей
      const s = label(shown) + '   ·   ';
      const tw = ctx.measureText(s).width;
      const bh = Math.round(fs * 1.5);
      ctx.fillStyle = hoverTv ? 'rgba(10,8,20,0.86)' : 'rgba(10,8,20,0.66)';
      ctx.fillRect(x0, y0 + H - bh, W, bh);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0 + H - bh, W, bh);
      ctx.clip();
      const off = still ? 0 : ((t * upx * 4.5) % tw) | 0;
      for (let x = x0 + pad - off; x < x0 + W; x += tw) txt(s, Math.round(x), Math.round(y0 + H - bh + (bh - fs) / 2 + pu), hoverTv ? '#ffffff' : '#e8e4f5');
      ctx.restore();
    };

    /* ── кадр ── */
    const frame = (t: number, dt: number) => {
      const list = chans.current;
      if (list && (!shown || !list.some((c) => c.id === curId) || (!still && t >= switchAt && list.length > 1))) pick(t, shown && list.some((c) => c.id === curId) ? 1 : 0);
      else if (list) pick(t, 0);
      const mode = screen(t);
      const on = clamp((t - onAt) / 0.4, 0, 1);
      // цвет света — насыщеннее среднего цвета картинки, иначе любой ролик красит комнату в серое; догоняет его плавно
      const m = (tvT[0] + tvT[1] + tvT[2]) / 3;
      const k = 1 - Math.exp(-dt * (mode === 'static' ? 20 : 6));
      for (let j = 0; j < 3; j++) tvC[j] += (clamp(m + (tvT[j] - m) * 1.6, 0.05, 1) - tvC[j]) * k;
      const target = mode === 'off' ? 0 : (mode === 'static' ? 1.05 + Math.random() * 0.25 : 0.7 + lumAvg * 0.9) * (hoverTv ? 1.12 : 1);
      tvI += (target * on - tvI) * Math.min(1, dt * 8);
      fireStep(t);
      fireStep(t + 0.02);
      // огонь дышит: яркость скачет и плавно догоняет
      fireI = still ? 1 : fireI + (0.8 + Math.random() * 0.4 - fireI) * Math.min(1, dt * 9);
      updateCat(t, dt);
      const p = pose(t);
      const cat = makeCat(p);
      const I = shade(t, cat);

      const Wd = canvas.width, Hd = canvas.height;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, Wd, Hd);
      for (let r = 0, i = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++, i++) if (glyph[i] > 0) ctx.drawImage(atlas, glyph[i] * cw, 0, cw, ch, c * cw, r * ch, cw, ch);
      ctx.imageSmoothingEnabled = false;
      ctx.globalCompositeOperation = 'source-in';
      ctx.drawImage(colors, 0, 0, Wd, Hd);
      ctx.globalCompositeOperation = 'destination-over';
      ctx.drawImage(solid, 0, 0, Wd, Hd);
      // свечение экрана на стене: широкий отсвет и ореол поярче вокруг самого телевизора — за предметами,
      // поэтому корпус и экран им не засвечиваются, а светится стена вокруг
      const col = tvC.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',');
      const gI = Math.min(1.2, I);
      gctx.globalCompositeOperation = 'source-over';
      gctx.clearRect(0, 0, Wd, Hd);
      gctx.save();
      gctx.translate(LX * upx, LY * upx);
      gctx.scale(0.75, 1);
      const g = gctx.createRadialGradient(0, 0, 0, 0, 0, 44 * upx);
      g.addColorStop(0, `rgba(${col},${0.34 * gI})`);
      g.addColorStop(0.3, `rgba(${col},${0.13 * gI})`);
      g.addColorStop(1, `rgba(${col},0)`);
      gctx.fillStyle = g;
      gctx.fillRect(-44 * upx, -44 * upx, 88 * upx, 88 * upx);
      gctx.restore();
      const hr = (SU.x1 - SU.x0) * upx * 1.25;
      const halo = gctx.createRadialGradient(LX * upx, LY * upx, 0, LX * upx, LY * upx, hr);
      halo.addColorStop(0, `rgba(${col},${0.4 * gI})`);
      halo.addColorStop(0.5, `rgba(${col},${0.16 * gI})`);
      halo.addColorStop(1, `rgba(${col},0)`);
      gctx.fillStyle = halo;
      gctx.fillRect(LX * upx - hr, LY * upx - hr, hr * 2, hr * 2);
      // тёплый отсвет камина на стене
      const fr = 40 * upx;
      const fg = gctx.createRadialGradient(FL.x * upx, FL.y * upx, 0, FL.x * upx, FL.y * upx, fr);
      fg.addColorStop(0, `rgba(255,128,48,${0.42 * fireI})`);
      fg.addColorStop(0.35, `rgba(255,104,40,${0.16 * fireI})`);
      fg.addColorStop(1, 'rgba(255,90,30,0)');
      gctx.fillStyle = fg;
      gctx.fillRect(FL.x * upx - fr, FL.y * upx - fr, fr * 2, fr * 2);
      gctx.globalCompositeOperation = 'destination-in';
      gctx.drawImage(fade, 0, 0);
      ctx.drawImage(glowCv, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      fire(t);
      vcr(t);

      // экран
      const x0 = SX0 * cw, y0 = SY0 * ch, W = (SX1 - SX0) * cw, H = (SY1 - SY0) * ch;
      ctx.fillStyle = '#000';
      ctx.fillRect(x0, y0, W, H);
      const ox = Math.floor((W - sw * ps) / 2), oy = Math.floor((H - sh * ps) / 2);
      if (on < 1 && mode !== 'off') {
        // включение кинескопа: полоса раскрывается из середины
        const hh = Math.max(ps, Math.round(H * on * on));
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, y0 + (H - hh) / 2, W, hh);
        ctx.clip();
        ctx.drawImage(scr, x0 + ox, y0 + oy, sw * ps, sh * ps);
        ctx.fillStyle = `rgba(255,255,255,${(1 - on) * 0.8})`;
        ctx.fillRect(x0, y0, W, H);
        ctx.restore();
      } else if (mode !== 'off') ctx.drawImage(scr, x0 + ox, y0 + oy, sw * ps, sh * ps);
      if (mode !== 'off') osd(t, mode);
      ctx.drawImage(glass, x0, y0);

      face(t, p, I);
      particles(t, p);
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!t0) t0 = now;
      acc += last ? Math.min(now - last, 100) : 33;
      last = now;
      if (acc < 40) return; // 25 кадров в секунду хватает
      const dt = acc / 1000;
      acc = 0;
      frame((now - t0) / 1000, dt);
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

    // неподвижная картинка: кот смотрит телевизор, первый канал; перерисовка — когда что-то поменялось
    let stillTimer = 0;
    const drawStill = () => {
      const any = !!chans.current?.length;
      onAt = -1;
      mood = any ? 'watch' : 'sleep';
      moodUntil = 1e9;
      lift = any ? 0 : 1;
      eyes = any ? 1 : 0;
      tvI = 1;
      for (let j = 0; j < 8; j++) frame(5, 0.2);
    };

    api.current = {
      next() {
        const t = still ? 5 : (performance.now() - t0) / 1000;
        if (chans.current?.length) pick(t, 1);
        else staticUntil = t + STATIC;
        if (still) drawStill();
      },
      pet() {
        const t = still ? 5 : (performance.now() - t0) / 1000;
        if (still) return;
        setMood('happy', 2.4, t);
        for (let j = 0; j < 3; j++) parts.push({ k: 'heart', x: rand(-2, 3), y: rand(-1, 1), vx: rand(-0.6, 0.6), vy: rand(-4.5, -3), t0: t + j * 0.22, life: 1.5, ch: '' });
        parts.push({ k: 'purr', x: 9, y: 4, vx: 0.8, vy: -1.6, t0: t, life: 1.8, ch: 'мрр' });
      },
      stroke() {
        const t = (performance.now() - t0) / 1000;
        if (still || t - lastStroke < 0.6) return;
        lastStroke = t;
        if (mood === 'sleep') peekUntil = t + 1.4;
      },
      hoverTv(on) {
        hoverTv = on;
        if (still) drawStill();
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
      if (still) drawStill();
    };

    Promise.all([document.fonts.load('16px DotGothic16', '@#%*'), document.fonts.load('16px DotGothic16', 'НЕТ')])
      .catch(() => {})
      .finally(() => {
        if (!alive) return;
        build();
        if (still) {
          drawStill();
          stillTimer = window.setInterval(drawStill, 2000);
        } else {
          mood = chans.current?.length ? 'watch' : 'sleep';
          moodUntil = mood === 'watch' ? rand(14, 20) : 1e9;
          lift = mood === 'watch' ? 0 : 1;
          eyes = mood === 'watch' ? 1 : 0;
          io.observe(canvas);
          start();
          window.addEventListener('pointermove', onMove, { passive: true });
          document.addEventListener('visibilitychange', onVis);
        }
        window.addEventListener('resize', onResize);
      });

    return () => {
      alive = false;
      stop();
      clearInterval(stillTimer);
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const rect = (x0: number, y0: number, x1: number, y1: number) => ({ left: x0 * u, top: y0 * u, width: (x1 - x0) * u, height: (y1 - y0) * u });
  return (
    <div className="den" ref={box_}>
      <div className="den-in">
      <canvas ref={cv} className="den-cv" aria-hidden="true" />
      {u > 0 && (
        <>
          {cur ? (
            <a
              className="den-hit den-tv"
              href={`/r/${cur.id}`}
              onClick={link}
              style={rect(SU.x0, SU.y0, SU.x1, SU.y1)}
              aria-label={`Телевизор: ${label(cur)}. Войти в комнату`}
              onPointerEnter={() => api.current?.hoverTv(true)}
              onPointerLeave={() => api.current?.hoverTv(false)}
              onFocus={() => api.current?.hoverTv(true)}
              onBlur={() => api.current?.hoverTv(false)}
            />
          ) : null}
          <button type="button" className="den-hit den-knob" style={rect(KNOB.x - KNOB.r - 0.6, KNOB.y - KNOB.r - 0.6, KNOB.x + KNOB.r + 0.6, KNOB.y + KNOB.r + 0.6)} onClick={() => api.current?.next()} aria-label="Переключить канал" />
          <button
            type="button"
            className="den-hit den-cat"
            style={rect(...toW(SOG, 50, 17), ...toW(SOG, 97, 50))}
            onClick={() => api.current?.pet()}
            onPointerMove={() => api.current?.stroke()}
            aria-label="Погладить кота"
          />
        </>
      )}
      </div>
    </div>
  );
}
