import lines from './constellations.json';
import catalog from './bsc5.json';

// Hoffleit & Warren, Bright Star Catalogue, 5th ed. (preliminary).
// https://heasarc.gsfc.nasa.gov/W3Browse/catalog/bsc5p.html
// HEASARC BSC5P, первые 400 по (Vmag, HR) с координатами J2000.
// [HR, RA°, Dec°, Vmag, B−V]. Для HR 4826 без B−V взято 0.30 по F0V.
const deg = Math.PI / 180;
export const latitude = 40 * deg;
const sinLat = Math.sin(latitude),
  cosLat = Math.cos(latitude);
// IAU WGCCRE, эпоха J2000. https://doi.org/10.1007/s10569-017-9805-5
const poleRA = 40.589 * deg,
  poleDec = 83.537 * deg;
const sinPole = Math.sin(poleDec),
  cosPole = Math.cos(poleDec);
function direction(ra: number, dec: number) {
  // Ортонормированный базис: нулевой меридиан, восток, северный полюс Сатурна.
  const u = Math.cos(dec * deg) * Math.cos(ra * deg - poleRA);
  const v = Math.cos(dec * deg) * Math.sin(ra * deg - poleRA);
  const w = Math.sin(dec * deg);
  return { x: u * sinPole - w * cosPole, y: v, z: u * cosPole + w * sinPole };
}
const stars = catalog.map(([hr, ra, dec, magnitude, bv]) => ({
  ...direction(ra, dec),
  hr,
  magnitude,
  color: bv < 0 ? '#a5cdff' : bv < 0.34 ? '#e3eeff' : bv < 0.79 ? '#fff6e1' : bv < 1.35 ? '#ffdaaa' : '#ffb585',
  mark: magnitude < 1.55 ? '*' : magnitude < 2.25 ? '+' : magnitude < 2.98 ? ':' : '.',
}));

// Круговые экваториальные орбиты. a (км), период (земные сутки), постановочная фаза.
// https://ssd.jpl.nasa.gov/sats/elem/sep.html
const moons = [
  ['Мимас', 186000, 0.94242, -0.83],
  ['Энцелад', 238400, 1.37022, 0.72],
  ['Тефия', 295000, 1.8878, -0.15],
  ['Диона', 377700, 2.73692, 2.53],
  ['Рея', 527200, 4.51821, 1.91],
  ['Титан', 1221900, 15.94545, 0.4],
] as const;
const day = (10 * 3600 + 33 * 60 + 38) / 86400;
const equator = 60268;
type Point = [number, number];
const smooth = (a: number) => {
  const v = Math.min(1, Math.max(0, a));
  return v * v * (3 - 2 * v);
};

// Вид на юг. X — радиус в экваториальной плоскости, Y — восток, Z — полюс.
// Купол развёрнут по азимуту; у горизонта проекция растянута по высоте.
function project(x: number, y: number, z: number): Point | null {
  const up = x * cosLat + z * sinLat,
    south = x * sinLat - z * cosLat;
  if (up <= 0 || south < 0) return null;
  const az = Math.atan2(y, south);
  const alt = Math.atan2(up, Math.hypot(south, y));
  return [120 - ((119 * az) / (Math.PI / 2)) * Math.cos(alt) ** 0.62, 69 - 66 * Math.sin(alt) ** 0.69];
}
function orbitAt(radius: number, a: number) {
  return project(radius * Math.cos(a) - cosLat, radius * Math.sin(a), -sinLat);
}

// Радиусы в единицах экваториального радиуса. Промежутки — Кассини и Энке.
// NASA PDS Ring-Moon Systems Node: https://pds-rings.seti.org/saturn/
const bands = [
  [1.32, 0.22, '.'],
  [1.37, 0.3, ':'],
  [1.41, 0.38, '.'],
  [1.46, 0.4, '+'],
  [1.51, 0.53, ':'],
  [1.535, 0.71, '+'],
  [1.57, 0.84, '='],
  [1.61, 0.88, 'o'],
  [1.66, 0.97, '#'],
  [1.71, 0.87, '+'],
  [1.76, 0.91, 'x'],
  [1.82, 0.95, 'o'],
  [1.875, 1, '='],
  [1.94, 0.94, '+'],
  [2.04, 0.76, '='],
  [2.11, 0.68, 'x'],
  [2.18, 0.67, ':'],
  [2.26, 0.72, '+'],
  [2.33, 0.52, '.'],
] as const;
function cacheRings(ctx: CanvasRenderingContext2D, unit: number, orbit: typeof orbitAt, height: number) {
  const layer = document.createElement('canvas');
  layer.width = ctx.canvas.width;
  layer.height = height * unit;
  const g = layer.getContext('2d')!;
  g.font = ctx.font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  bands.forEach(([r, brightness, mark], i) => {
    const limit = Math.acos(1 / (r * cosLat));
    let last: Point | null = null;
    g.fillStyle = r < 1.53 ? '#b8b1ee' : r < 1.95 ? ['#ffebcd', '#ffe4be', '#f4dff9'][i % 3] : '#d4c4ff';
    g.globalAlpha = brightness;
    for (let j = 0; j <= 1200; j++) {
      const a = limit * (j / 600 - 1);
      const p = orbit(r, a);
      if (!p || (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.01)) continue;
      last = p;
      g.fillText(mark, p[0] * unit, p[1] * unit);
    }
  });
  return layer;
}

// При высоте Солнца 22° над экватором границы тени на каждой орбите
// задаются касательными лучами к сфере: r²(1 − cos²δ cos²φ) = 1.
function illuminated(angle: number, unit: number, orbit: typeof orbitAt, layer: HTMLCanvasElement) {
  const center = Math.atan2(Math.sin(0.55 - angle), Math.cos(0.55 - angle));
  const path = new Path2D();
  path.rect(0, 0, layer.width, layer.height);
  if (Math.abs(center) > 1.65) return path;
  const edgeAngle = (radius: number, sign: number) => {
    const span = Math.acos(Math.sqrt(1 - 1 / radius ** 2) / Math.cos(22 * deg));
    const limit = Math.acos(1 / (radius * cosLat)) - 0.00001;
    const a = Math.max(-limit, Math.min(limit, center + sign * span));
    return a;
  };
  const edge = (radius: number, sign: number) => orbit(radius, edgeAngle(radius, sign))!;
  const [x, y] = edge(1.306, -1);
  path.moveTo(x * unit, y * unit);
  for (let i = 1; i <= 96; i++) {
    const [u, v] = edge(1.306 + i * 0.012, -1);
    path.lineTo(u * unit, v * unit);
  }
  // Замыкаем дугу за внешней границей F.
  const a = edgeAngle(2.458, -1),
    b = edgeAngle(2.458, 1);
  for (let j = 1; j < 48; j++) {
    const [u, v] = orbit(2.458, a + ((b - a) * j) / 48)!;
    path.lineTo(u * unit, v * unit);
  }
  for (let i = 96; i >= 0; i--) {
    const [u, v] = edge(1.306 + i * 0.012, 1);
    path.lineTo(u * unit, v * unit);
  }
  path.closePath();
  return path;
}

// Линии J2000: Olaf Frohn, d3-celestial, BSD-3-Clause.
// https://github.com/ofrohn/d3-celestial/blob/master/data/constellations.lines.json
// Координаты округлены до 0.01°, лицензия в public/d3-celestial-LICENSE.txt.
const figures = lines.map(({ name, rank, paths }) => ({
  name,
  rank,
  paths: paths.map((path) => path.map(([ra, dec]) => direction(ra, dec))),
}));
export const programs = ['Небо Сатурна', 'Созвездия', 'Земля отсюда'];
export type View = { program: number; near: boolean; pointer: Point | null };
type ObjectPoint = { p: Point; name: string };
type Camera = (p: Point) => Point;
const catOutline: Point[] = [
  [0, 4],
  [1, 2],
  [1.5, 0],
  [3, 1.7],
  [5, 1.7],
  [6.5, 0],
  [7, 2],
  [8, 4],
  [7, 6],
  [5, 7],
  [3, 7],
  [1, 6],
];

function annotations(
  ctx: CanvasRenderingContext2D,
  unit: number,
  view: View,
  locate: (v: ReturnType<typeof direction>) => Point | null,
  objects: ObjectPoint[],
  catPositions: Point[],
) {
  const { near, program, pointer } = view;
  const show = near || program === 1;
  if (!show && !pointer) return;
  const portrait = ctx.canvas.width === 60 * unit;
  const limit = portrait ? (near ? 106 : 59) : near ? 131 : 64;
  const inside = ([x, y]: Point) =>
    x > 1 &&
    x < (portrait ? 59 : 239) &&
    y < limit &&
    y > 0 &&
    (near || (((portrait ? x * 4 : x) - 120) / 118) ** 2 + ((y - 73) / 70) ** 2 < 0.98);
  const occupied: Point[] = [];
  const label = (name: string, x: number, y: number, color: string) => {
    if (pointer && Math.abs(pointer[0] - x) < 19 && Math.abs(pointer[1] + 3 - y) < 5) return;
    ctx.save();
    ctx.font = '600 ' + Math.round(unit * (near ? 2.2 : 1.98)) + 'px Inter, sans-serif';
    ctx.shadowColor = '#060317';
    ctx.shadowBlur = unit * 0.85;
    ctx.fillStyle = color;
    ctx.fillText(name, x * unit, y * unit);
    ctx.restore();
  };
  const join = (a: Point, b: Point, bright = false) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy);
    if (length > (near ? 75 : 34)) return;
    ctx.fillStyle = bright ? '#e5bcff' : '#998ada';
    for (let i = 0.8; i < length - 0.4; i += 1.05)
      ctx.fillText('·', (a[0] + (dx * i) / length) * unit, (a[1] + (dy * i) / length) * unit);
  };
  const labels: ObjectPoint[] = [];
  const points: Point[] = [];
  ctx.globalAlpha = 1;
  for (const figure of figures) {
    const visible: Point[] = [];
    for (const path of figure.paths) {
      let prev: Point | null = null;
      for (const v of path) {
        const p = locate(v);
        if (!p || !inside(p)) {
          prev = null;
          continue;
        }
        if (show) {
          if (prev) join(prev, p);
          ctx.fillStyle = '#b1afee';
          ctx.fillText('.', p[0] * unit, p[1] * unit);
        }
        prev = p;
        visible.push(p);
        if (pointer) objects.push({ p, name: figure.name });
      }
    }
    if (!show || visible.length < 2) continue;
    points.push(...visible);
    if (!near && figure.rank > 2) continue;
    const x = visible.reduce((n, p) => n + p[0], 0) / visible.length;
    let y = Math.min(...visible.map((p) => p[1])) - 2.4;
    if (y < 6 || !inside([x, y - 2])) y = Math.max(...visible.map((p) => p[1])) + 2.6;
    const half = figure.name.length * 0.66;
    if (
      !inside([x - half, y - 1]) ||
      !inside([x + half, y - 1]) ||
      (!near && (portrait ? x + half > 32 && x - half < 44 && y > 53 : x > 124 && x < 152 && y > 40))
    )
      continue;
    if (occupied.some((p) => Math.abs(p[0] - x) < half + 10 && Math.abs(p[1] - y) < 4)) continue;
    occupied.push([x, y]);
    labels.push({ name: figure.name, p: [x, y] });
  }
  if (program === 1) {
    // Двенадцать вершин по ушам и щекам кота из AsciiLogo.cat().
    const k = portrait ? (near ? 1.35 : 0.89) : near ? 2.6 : 1.37;
    const candidates: Point[] = portrait
      ? [
          [14, 29],
          [43, 27],
          [30, 16],
          [14, 44],
        ]
      : near
        ? [
            [37, 38],
            [197, 31],
            [60, 94],
            [182, 95],
            [124, 39],
          ]
        : [
            [53, 34],
            [184, 32],
            [82, 23],
            [155, 23],
          ];
    const score = ([x, y]: Point) =>
      points.concat(occupied).filter((p) => Math.abs(x - p[0]) < 6 * k && Math.abs(y - p[1]) < 6 * k).length;
    const [cx, cy] = (catPositions[Number(near)] ??= candidates.sort((a, b) => score(a) - score(b))[0]);
    const outline = catOutline.map(([u, v]): Point => [cx + (u - 4) * k, cy + (v - 3.5) * k]);
    outline.forEach((p, i) => {
      join(p, outline[(i + 1) % outline.length], true);
      ctx.fillStyle = '#ffd5ff';
      ctx.fillText('*', p[0] * unit, p[1] * unit);
      objects.push({ p, name: 'Кот' });
    });
    ctx.fillStyle = '#f7ddff';
    ctx.fillText('·', (cx - 1.55 * k) * unit, cy * unit);
    ctx.fillText('·', (cx + 1.55 * k) * unit, cy * unit);
    ctx.fillText('^', cx * unit, (cy + k) * unit);
    label('Кот', cx, cy + 3.5 * k + 2.4, '#ffceff');
    for (const {
      p: [x, y],
      name,
    } of labels) {
      if (Math.abs(x - cx) < 5 * k + name.length * 0.7 && y > cy - 5 * k && y < cy + 3.5 * k + 6) continue;
      label(name, x, y, '#ddd7ff');
    }
  } else {
    for (const { p, name } of labels) label(name, ...p, '#ddd7ff');
  }
}

export function makeSky(ctx: CanvasRenderingContext2D, unit: number, hubs: Point[], portrait: boolean) {
  const catPositions: Point[] = [];
  const ringLayers: HTMLCanvasElement[] = [];
  const cameras: Camera[] = [
    (p) => p,
    ([x, y]) => [120 + (x - 120) * 2.6, 65 + (y - 23) * 3],
    ([x, y]) => [120 + (x - 186) * 2.7, 65 + (y - 46) * 3],
  ];
  const night = ctx.createLinearGradient(0, 0, 0, unit * 132);
  night.addColorStop(0, '#060415');
  night.addColorStop(1, '#332556');
  const sky = ctx.createLinearGradient(0, 0, 0, unit * 73);
  sky.addColorStop(0, '#070619');
  sky.addColorStop(0.53, '#171335');
  sky.addColorStop(1, '#503975');
  const dusk = ctx.createLinearGradient(0, 0, 0, unit * 72);
  dusk.addColorStop(0, '#291f55');
  dusk.addColorStop(0.62, '#55447d');
  dusk.addColorStop(1, '#db8c75');
  function halo(x: number, y: number, size: number, color: string) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
  }
  return (t: number, angle: number, power: number, view: View) => {
    const { near, program, pointer } = view;
    const map = near ? (program === 2 ? 2 : 1) : 0;
    const camera: Camera = !portrait
      ? cameras[map]
      : map === 0
        ? ([x, y]) => [x / 4, y * 0.93]
        : map === 1
          ? ([x, y]) => [30 + (x - 120) * 0.58, 52 + (y - 24) * 2.35]
          : ([x, y]) => [30 + (x - 186) * 0.67, 53 + (y - 46) * 2.45];
    const height = portrait ? (near ? 108 : 65) : near ? 132 : 77;
    const orbit = (r: number, a: number) => {
      const p = orbitAt(r, a);
      return p ? camera(p) : null;
    };
    const objects: ObjectPoint[] = [];
    ctx.save();
    ctx.fillStyle = near ? night : sky;
    ctx.fillRect(0, 0, ctx.canvas.width, unit * height);
    if (power > 0) {
      ctx.globalAlpha = power;
      ctx.fillStyle = dusk;
      ctx.fillRect(0, 0, ctx.canvas.width, unit * height);
    }
    const hour = angle + 55 * deg,
      c = Math.cos(hour),
      s = Math.sin(hour);
    const locate = ({ x, y, z }: ReturnType<typeof direction>) => {
      const p = project(x * c + y * s, y * c - x * s, z);
      return p ? camera(p) : null;
    };
    const ringPower = program === 0 ? smooth((t - 2.25) / 1.65) * (near ? 0.32 : 1) : 0;
    if (program === 2) {
      const [x, y] = camera([201, 64]);
      const sunset = ctx.createRadialGradient(
        x * unit,
        y * unit,
        0,
        x * unit,
        y * unit,
        (portrait ? (near ? 67 : 33) : near ? 175 : 88) * unit,
      );
      sunset.addColorStop(0, '#ffcc8e');
      sunset.addColorStop(0.14, '#e47c75');
      sunset.addColorStop(0.42, '#844581');
      sunset.addColorStop(1, '#41348400');
      ctx.globalAlpha = 1;
      ctx.fillStyle = sunset;
      ctx.fillRect(0, 0, ctx.canvas.width, height * unit);
    }
    for (const star of stars) {
      const strength = smooth((t - 0.22 - 0.45 * Math.max(0, star.magnitude)) / 0.98);
      if (!strength) continue;
      const p = locate(star);
      if (!p) continue;
      const x = p[0] * unit,
        y = p[1] * unit;
      const brightness = strength * Math.min(1, 1.32 - star.magnitude * 0.115);
      if (!near && star.magnitude < 0.8) {
        const [hx, hy] = hubs[x < ctx.canvas.width / 2 ? 0 : 1];
        ctx.globalAlpha = 0.083 * strength;
        ctx.fillStyle = '#c8caff';
        for (let j = 0; j < 60; j++) {
          const k = j / 60;
          ctx.fillText('.', x + (hx * unit - x) * k, y + (hy * unit - y) * k);
        }
      }
      ctx.globalAlpha = brightness;
      if (star.magnitude < 3.2)
        halo(x, y, unit * (4.65 - star.magnitude), star.color + (star.magnitude < 2 ? '59' : '38'));
      ctx.fillStyle = star.color;
      ctx.fillText(star.mark, x, y);
      if (star.magnitude < 1) {
        for (const sign of [-1, 1]) {
          ctx.fillText('-', x + sign * unit, y);
          ctx.fillText('|', x, y + sign * unit * 1.24);
        }
      }
    }
    if (ringPower > 0) {
      const rings = (ringLayers[map] ??= cacheRings(ctx, unit, orbit, height));
      if (pointer)
        for (const [radius, name] of [
          [1.43, 'Кольцо C'],
          [1.76, 'Кольцо B'],
          [2.14, 'Кольцо A'],
          [2.33, 'Кольцо F'],
        ] as const) {
          for (let j = -50; j <= 50; j++) {
            const p = orbit(radius, j * 0.02);
            if (p && Math.hypot(p[0] - pointer[0], p[1] - pointer[1]) < 3) objects.push({ p, name });
          }
        }
      ctx.save();
      ctx.globalAlpha = ringPower * 0.16;
      ctx.drawImage(rings, 0, 0);
      ctx.clip(illuminated(angle, unit, orbit, rings), 'evenodd');
      ctx.globalAlpha = ringPower;
      ctx.drawImage(rings, 0, 0);
      ctx.restore();
    }
    if (program === 0)
      for (const [name, km, period, phase] of moons) {
        const a = phase + angle * (day / period - 1);
        const point = orbit(km / equator, a);
        if (!point) continue;
        objects.push({ name, p: point });
        const titan = name === 'Титан';
        const x = unit * point[0],
          y = unit * point[1];
        ctx.globalAlpha = smooth((t - 1.35) / 1.3);
        halo(x, y, unit * (titan ? 6 : 3), titan ? '#ffa64199' : '#aacaff80');
        ctx.fillStyle = titan ? '#ffc278' : '#e7e6ff';
        ctx.fillText(titan ? '@' : 'o', x, y);
      }
    annotations(ctx, unit, view, locate, objects, catPositions);
    ctx.globalAlpha = 1;
    if (program === 2) {
      // Сценическая реконструкция заката. Разнос Земли и Луны увеличен до читаемого.
      const earth = camera([189, 51]),
        moon = camera([portrait ? 197 : 192, 50.5]);
      const [x, y] = earth;
      halo(x * unit, y * unit, unit * 5, '#7ccfffaa');
      ctx.fillStyle = '#baf4ff';
      ctx.fillText('●', x * unit, y * unit);
      ctx.fillStyle = '#ede0da';
      ctx.fillText('•', moon[0] * unit, moon[1] * unit);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#30152d';
      ctx.shadowBlur = unit * 0.6;
      ctx.textAlign = 'right';
      ctx.font = 'bold ' + Math.round(unit * 2.35) + 'px monospace';
      ctx.fillText('Мы здесь  -->', (x - 1.6) * unit, y * unit);
      objects.unshift({ name: 'Земля', p: earth }, { name: 'Луна', p: moon });
    }
    ctx.restore();
    if (pointer) {
      const [x, y] = pointer;
      let name = 'Небо Сатурна',
        best = Infinity;
      for (const obj of objects) {
        const d = Math.hypot(x - obj.p[0], y - obj.p[1]);
        if (d < best) {
          name = obj.name;
          best = d;
        }
      }
      ctx.save();
      ctx.fillStyle = '#fff3c4';
      ctx.shadowColor = '#0b081c';
      ctx.shadowBlur = unit;
      ctx.textAlign = 'right';
      ctx.font = 'bold ' + Math.round(2.4 * unit) + 'px monospace';
      ctx.fillText('-->', x * unit, y * unit);
      ctx.textAlign = 'center';
      ctx.font = 'bold ' + Math.round(2.1 * unit) + 'px Inter, sans-serif';
      ctx.fillText(
        name,
        Math.min(portrait ? 46 : 225, Math.max(14, x)) * unit,
        Math.min(near ? (portrait ? 104 : 128) : 59, y + 3) * unit,
      );
      ctx.restore();
    }
    // Оценка среднего света от сумерек и открытой части яркого кольца B.
    // Не считываем пиксели полного холста в каждом кадре.
    let lit = 0;
    for (let i = -8; i <= 8; i++) {
      const cos = Math.cos(0.55 - angle - 0.09 * i) * Math.cos(22 * deg);
      if (cos < Math.sqrt(1 - 1 / 1.76 ** 2)) lit++;
    }
    const ice = (ringPower * lit) / 17;
    const color: [number, number, number] = [
      91 + power * 103 + ice * 51,
      77 + power * 59 + ice * 47,
      176 + power * 12 + ice * 30,
    ];
    return { color, strength: 0.48 + power * 0.42 + ice * 0.23 };
  };
}
