const WIDTH = 1728, HEIGHT = 1404, R = 344;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const palette = [
  [156, 139, 229], [188, 190, 255], [239, 226, 255],
  [255, 239, 193], [255, 206, 131], [255, 183, 118], [242, 146, 100],
  [110, 237, 255], [154, 255, 214],
];
const glyphs = ['.  ', '.,:', ':~-', '=~+', 'x*+', 'o%=', '80&', '#M@', '@#W'];
const levels = 48;

// Атлас знаков с разной плотностью. За кадр меняются только их координаты и оттенки.
function makeAtlas(w: number, h: number, ring: boolean) {
  const sheet = document.createElement('canvas');
  sheet.width = levels * w;
  sheet.height = palette.length * 3 * h;
  const ctx = sheet.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = (ring ? '' : 'bold ') + Math.floor(w * (ring ? 1.33 : 1.6)) + 'px Consolas, monospace';
  palette.forEach(([red, green, blue], i) => {
    for (let l = 0; l < levels; l++) {
      const t = l / (levels - 1);
      const shade = (f: number) => 'rgb(' + [red * f + 9, green * f + 7, blue * f + 22].join(',') + ')';
      const chars = glyphs[Math.round(t * (glyphs.length - 1))];
      const x = l * w;
      if (!ring) {
        ctx.fillStyle = shade(0.012 + t * t * 0.64);
        ctx.fillRect(x, i * h * 3, w, h * 3);
      }
      ctx.fillStyle = shade(0.28 + t * (ring ? .94 : 1.02));
      for (let j = 0; j < 3; j++) {
        ctx.fillText(chars[j], x + w / 2, (i * 3 + j + 0.54) * h, w);
      }
    }
  });
  const pixels = ctx.getImageData(0, 0, sheet.width, sheet.height).data;
  return { data: new Uint32Array(pixels.buffer), w, h };
}

// Расстояние от центра в радиусах планеты, яркость и оттенок отдельных полос.
// Между плотным внутренним и более холодным внешним кольцами — щель Кассини.
const rings = [
  [1.16, .15, 1], [1.23, .28, 1], [1.29, .22, 2], [1.34, .34, 2], [1.4, .28, 2],
  [1.45, .60, 4], [1.48, .82, 4], [1.51, .62, 4], [1.54, .64, 4],
  [1.57, .82, 3], [1.6, .85, 3], [1.63, .75, 4], [1.66, .88, 3],
  [1.69, .95, 3], [1.72, .88, 3], [1.75, 1, 3], [1.78, .78, 3],
  [1.81, .96, 3], [1.84, .94, 3],
  [1.93, .65, 2], [1.96, .72, 2], [1.99, .68, 2], [2.02, .62, 2],
  [2.05, .51, 1], [2.1, .48, 1], [2.13, .64, 2], [2.2, .49, 2], [2.23, .2, 1],
];

// Координаты в радиусах Сатурна. Ось Y направлена к южному полюсу.
// Размеры и расстояния спутников подобраны для читаемости на маленьком экране.
const moons = [
  { radius: 2.37, size: .114, phase: 2.75, rate: .63, tilt: -.088, tint: 5 },
  { radius: 2.32, size: .078, phase: 5.67, rate: .86, tilt: .09, tint: 2 },
  { radius: 2.28, size: .058, phase: 4.1, rate: 1.18, tilt: .054, tint: 1 },
];

const sx = -.58, sy = -.31, sz = Math.sqrt(1 - sx * sx - sy * sy);
const polarRadius = .9;
const q2 = polarRadius ** 2;
const sunLength = sx * sx + sy * sy / q2 + sz * sz;

// Пересечение луча к Солнцу со сплюснутой планетой.
function eclipse(x: number, y: number, z: number) {
  const t = -(x * sx + y * sy / q2 + z * sz) / sunLength;
  if (t <= 0) return 0;
  const d2 = (x + t * sx) ** 2 + (y + t * sy) ** 2 / q2 + (z + t * sz) ** 2;
  return clamp((1.12 - d2) * 4.2);
}

function ringOpacity(radius: number) {
  if (radius < 1.16 || radius > 2.18) return 0;
  if (radius < 1.45) return .18;
  if (radius < 1.86) return .78;
  if (radius < 1.92 || (radius > 2.05 && radius < 2.09)) return .08;
  return .48;
}

export function createSaturnRenderer(canvas: HTMLCanvasElement) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const w = canvas.clientWidth < 500 ? 10 : 8;
  const h = Math.round(w * 1.4);
  const globe = makeAtlas(w, h, false);
  const ice = makeAtlas(w, h, true);
  const lunar = makeAtlas(4, 5, false);
  const random = (i: number) => {
    const n = Math.sin(i * 71.91) * 44158.55;
    return n - Math.floor(n);
  };

  // Один вывод буфера на кадр вместо тысяч drawImage для отдельных букв.
  const frame = ctx.createImageData(WIDTH, HEIGHT);
  const pixels = new Uint32Array(frame.data.buffer);
  function print(sheet: ReturnType<typeof makeAtlas>, x: number, y: number, light: number, tint: number, noise: number) {
    const { w, h, data } = sheet;
    const sx = Math.round(clamp(light) * (levels - 1)) * w;
    const sy = (tint * 3 + Math.floor(noise * 3)) * h;
    let from = sy * levels * w + sx;
    let to = Math.round(y - h / 2) * WIDTH + Math.round(x - w / 2);
    // Полупрозрачный край знака не должен стирать уже нарисованную поверхность.
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const pixel = data[from + i];
        if (pixel && (!pixels[to + i] || (pixel >>> 24) >= 128)) pixels[to + i] = pixel;
      }
      from += levels * w;
      to += WIDTH;
    }
  }

  // Блики во льду движутся вместе с кольцами, на внутренних орбитах быстрее.
  const glints = Array.from({ length: 24 }, (_, i) => ({
    phase: random(i) * Math.PI * 2,
    radius: i % 2 ? 2.15 : 1.78,
    pulse: 8 + random(i + 9) * 11,
  }));

  return (angle: number, pitch: number) => {
    const roll = -0.445 + 0.10 * Math.sin(angle * 0.62);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    pixels.fill(0);

    const satellites = moons.map(m => {
      const phase = m.phase - angle * m.rate;
      const x = m.radius * Math.cos(phase);
      const y = m.radius * Math.sin(phase) * Math.sin(m.tilt);
      const z = m.radius * Math.sin(phase) * Math.cos(m.tilt);
      return { ...m, x, y, z, depth: z * cp - y * sp };
    }).sort((a, b) => a.depth - b.depth);

    function drawMoons(side: number) {
      for (const moon of satellites) {
        if (moon.depth * side < 0) continue;
        const { x, y, z, size, tint } = moon;
        const cx = WIDTH / 2 + (x * cr - (y * cp + z * sp) * sr) * R;
        const cy = HEIGHT / 2 + (x * sr + (y * cp + z * sp) * cr) * R;
        const shade = 1 - .82 * eclipse(x, y, z);
        const r = size * R;
        const { w, h } = lunar;
        for (let j = -Math.floor(r / h) * h; j <= r; j += h) {
          for (let i = -Math.floor(r / w) * w; i <= r; i += w) {
            const u = (i * cr + j * sr) / r, v = (j * cr - i * sr) / r;
            const d = 1 - u * u - v * v;
            if (d < 0) continue;
            const light = u * sx + v * (sy * cp + sz * sp) + Math.sqrt(d) * (sz * cp - sy * sp);
            const noise = random(i + j * WIDTH);
            print(lunar, cx + i, cy + j, shade * (.14 + clamp(light) ** .62 * (.75 + noise * .24) + .23 * (1 - d) ** 5), light < 0 ? 0 : tint, noise);
          }
        }
      }
    }

    function drawRings(side: number) {
      for (const [radius, value, tint] of rings) {
        // Равномерный шаг в плоскости экрана, даже на узких концах эллипса.
        const spacing = w / (radius * R);
        let a = radius * 17 % 1 * spacing;
        let index = 0;
        while (a < Math.PI) {
          const u = Math.cos(a), v = Math.sin(a);
          const px = radius * u, z = radius * v * side;
          const x = (px * cr - z * sp * sr) * R;
          const y = (px * sr + z * sp * cr) * R;
          const noise = random(index++ + radius);
          a += spacing / Math.sqrt(v * v + u * u * sp * sp + spacing * .5);
          // На дальней половине колец планета затеняет часть ледяных частиц.
          const shadow = eclipse(px, 0, z);
          const shimmer = Math.sin(7 * px + angle * 3 / radius + noise * 8);
          const light = (value + shimmer * .068) * (1 - shadow * .58) * (side < 0 ? .87 : 1);
          print(ice, WIDTH / 2 + x, HEIGHT / 2 + y, light, shadow > .5 ? 0 : tint, noise);
        }
      }
    }

    drawMoons(-1);
    drawRings(-1);
    const flatten = Math.sqrt(q2 * cp * cp + sp * sp);
    for (let y = -Math.ceil(R / h) * h; y <= R; y += h) {
      for (let x = -Math.ceil(R / w) * w; x <= R; x += w) {
        const nx = (x * cr + y * sr) / R;
        const ny = (y * cr - x * sr) / (R * flatten);
        const d = 1 - nx * nx - ny * ny;
        if (d < 0) continue;
        // Первая точка встречи луча камеры с поверхностью эллипсоида.
        const nz = Math.sqrt(d);
        const depth = (ny * sp * cp * (1 - q2) + polarRadius * nz) / flatten;
        const py = ny * flatten * cp - depth * sp;
        const pz = ny * flatten * sp + depth * cp;
        const latitude = py / polarRadius;
        const longitude = Math.atan2(nx, pz) - angle;

        // Вихрь отклоняет соседние струи. У полюса виден шестиугольный фронт.
        const noise = random(y * WIDTH + x);
        const dx = Math.sin((longitude + .45) * .5) * 2;
        const dy = latitude + .31;
        const vortex = Math.exp(-32 * dx * dx - 280 * dy * dy);
        const wave = .012 * Math.sin(longitude * 5 + latitude * 13)
          + .008 * Math.cos(longitude * 11 - latitude * 29 + angle);
        const t = latitude + wave + vortex * dx * .64;
        const stripe = .085 * Math.sin(25 * t) + .061 * Math.sin(55 * t)
          + .04 * Math.cos(93 * t) + .025 * Math.sin(162 * t) + .12 * vortex;
        const polar = clamp((Math.abs(t) - .57) * 2.65);
        const hex = latitude + .012 * Math.cos(6 * longitude);
        const aurora = clamp(1 - Math.abs(hex + .91) * 32) * (.73 + .27 * Math.sin(17 * longitude + 3 * angle));

        // Проекция колец на облака вдоль того же луча, который освещает спутники.
        const ray = -py / sy;
        let shadow = ray > 0 ? ringOpacity(Math.hypot(nx + ray * sx, pz + ray * sz)) : 0;
        for (const moon of satellites) {
          const mx = moon.x - nx, my = moon.y - py, mz = moon.z - pz;
          const distance = mx * sx + my * sy + mz * sz;
          if (distance <= 0) continue;
          const miss = mx * mx + my * my + mz * mz - distance * distance;
          shadow = Math.max(shadow, .88 * clamp(1.6 - miss / (moon.size * moon.size)));
        }
        const sun = (nx * sx + py * sy / q2 + pz * sz) / Math.sqrt(1 + (1 / q2 - 1) * latitude ** 2);
        const diffuse = Math.pow(clamp(sun + .04), .67) * (1 - shadow);
        const edge = (1 - nz) ** 3;
        const light = (.84 + stripe - .26 * polar) * (.11 + diffuse)
          + edge * .37 + (noise - .5) * .085 + aurora * .43;
        const tint = aurora > .32 ? (aurora > .67 ? 8 : 7)
          : Math.round(clamp(diffuse * 1.6) * (4.45 - 3.1 * polar - stripe * 5));
        print(globe, WIDTH / 2 + x, HEIGHT / 2 + y, light, tint, noise);
      }
    }
    drawRings(1);
    drawMoons(1);
    ctx.putImageData(frame, 0, 0);
    ctx.save();
    ctx.fillStyle = '#fff9e8';
    ctx.shadowColor = '#ffdb86';
    ctx.shadowBlur = 14;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 28px monospace';
    for (const { phase, radius, pulse } of glints) {
      const a = phase - angle * 2.4 / radius ** 1.5;
      const x = radius * Math.cos(a), y = radius * Math.sin(a) * sp;
      if (Math.sin(a) < 0 && x * x + (y / flatten) ** 2 < 1.1) continue;
      if (satellites.some(m => m.depth > 0 && (m.x - x) ** 2 + (m.y * cp + m.z * sp - y) ** 2 < m.size ** 2)) continue;
      const strength = Math.max(0, Math.cos(angle * pulse + phase * 13)) ** 6;
      if (strength < .04) continue;
      ctx.globalAlpha = strength * (1 - eclipse(x, 0, radius * Math.sin(a)));
      ctx.fillText('+', WIDTH / 2 + (x * cr - y * sr) * R, HEIGHT / 2 + (x * sr + y * cr) * R);
    }
    ctx.restore();
  };
}
