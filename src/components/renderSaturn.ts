const clamp = (n: number) => Math.max(0, Math.min(1, n));
const violet = [125, 71, 247], lavender = [225, 205, 255];
const iceBlue = [193, 206, 255], pearl = [245, 223, 255];

// Пояса меняют только плотность облаков. Цвет плавно следует за освещением.
const belts = [
  [-1, .77], [-.82, .82], [-.67, .89], [-.54, .83],
  [-.43, .94], [-.27, .87], [-.12, .97], [.06, 1],
  [.24, .90], [.42, .94], [.68, .84], [1, .76],
] as const;
function smooth(t: number) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}

const glyphs = ['.:,', ':;~', '=~+', '+ox', 'x*o', 'o%8', '80&', '#M@', '@#W'];

// Только покрытие чернилами. Цвет и освещённость вычисляются в точке на сфере.
function makeAtlas(stride: number, w: number, h: number, bold: boolean, chars = glyphs.join('')) {
  const sheet = document.createElement('canvas');
  sheet.width = chars.length * w;
  sheet.height = h;
  const ctx = sheet.getContext('2d', { willReadFrequently: true })!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = (bold ? 'bold ' : '') + Math.round(w * 1.57) + 'px Consolas, monospace';
  for (let i = 0; i < chars.length; i++) ctx.fillText(chars[i], (i + .5) * w, h * .56, w);
  const pixels = ctx.getImageData(0, 0, sheet.width, h).data;
  const masks = Array.from(chars, (_, i) => {
    const mask = new Uint32Array(w * h);
    let size = 0;
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        const alpha = pixels[4 * (row * sheet.width + w * i + col) + 3];
        // Смещение и альфа в одном числе, без временного массива при смене кегля.
        if (alpha) mask[size++] = ((row * stride + col) << 8) | alpha;
      }
    }
    return mask.subarray(0, size);
  });
  return { w, h, masks };
}

// Радиус дорожки, прозрачность льда и номер символа. Пустые интервалы — Кассини и Энке.
const rings = [
  [1.17, .34, 0], [1.24, .42, 1], [1.31, .5, 1], [1.39, .52, 2], // C
  [1.45, .66, 2], [1.49, .82, 3], [1.53, .72, 2], [1.57, .82, 3],
  [1.61, .95, 4], [1.65, .88, 3], [1.69, .9, 4], [1.73, 1, 4],
  [1.76, .83, 3], [1.8, .96, 4], [1.83, 1, 3], // B
  [1.95, .85, 3], [1.99, .73, 2], [2.03, .77, 3], [2.065, .68, 2],
  [2.125, .7, 2], [2.16, .77, 2], // A
  [2.235, .68, 0], // F
];

// Координаты в радиусах Сатурна. Ось Y направлена к южному полюсу.
// Размеры и расстояния спутников подобраны для читаемости на маленьком экране.
const moons = [
  { radius: 2.37, size: .114, phase: 2.75, rate: .63, tilt: -.088, tint: pearl, titan: true },
  { radius: 2.32, size: .078, phase: 5.67, rate: .86, tilt: .09, tint: lavender },
  { radius: 2.28, size: .058, phase: 4.1, rate: 1.18, tilt: .054, tint: iceBlue },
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
  if (radius < 1.45) return .14;
  if (radius < 1.83) return .74;
  if (radius < 1.95 || (radius > 2.08 && radius < 2.11)) return 0;
  return .48;
}

export function createSaturnRenderer(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number, origin?: DOMRect) {
  // На телефоне сохраняем плотность пикселей сцены. Для больших экранов
  // ограничиваем полноэкранный буфер четырьмя мегапикселями.
  const sceneWidth = origin?.width ?? cssWidth;
  const sceneRatio = Math.min(devicePixelRatio || 1, 1600 / sceneWidth);
  const ratio = origin ? Math.min(sceneRatio, Math.sqrt(4_000_000 / (cssWidth * cssHeight))) : sceneRatio;
  const width = canvas.width = Math.round(cssWidth * ratio);
  const height = canvas.height = Math.round(cssHeight * ratio);
  const ctx = canvas.getContext('2d')!;
  const radius = sceneWidth * ratio * .199;
  const w = Math.max(4, Math.round(Math.max(6, Math.min(7, sceneWidth / 118)) * ratio));
  const h = Math.round(w * 1.42);
  const cloudAtlases: ReturnType<typeof makeAtlas>[] = [];
  const ice = makeAtlas(width, Math.round(w * .7), Math.round(h * .7), true, '.:*=o');

  // На узком экране соседние дорожки B проецируются в одну строку знаков.
  const tracks = sceneWidth < 510 ? rings.filter((_, i) => i !== 6 && i !== 9 && i !== 12) : rings;
  const frame = ctx.createImageData(width, height);
  const pixels = new Uint32Array(frame.data.buffer);
  const arcSteps = 128;
  const arc = new Float64Array(arcSteps + 1);

  // Source-over на прямой RGBA. Прозрачность сохраняется и между частицами льда.
  function blend(at: number, color: number, alpha: number) {
    const prev = pixels[at];
    if (!prev || alpha === 255) {
      pixels[at] = color | (alpha << 24);
      return;
    }
    const remain = (prev >>> 24) * (1 - alpha / 255);
    const out = remain + alpha;
    const mix = alpha / out;
    const r = prev & 255, g = (prev >>> 8) & 255, b = (prev >>> 16) & 255;
    pixels[at] = (r + ((color & 255) - r) * mix) |
      ((g + (((color >>> 8) & 255) - g) * mix) << 8) |
      ((b + ((color >>> 16) - b) * mix) << 16) | (Math.round(out) << 24);
  }

  function stamp(sheet: ReturnType<typeof makeAtlas>, x: number, y: number, index: number, red: number, green: number, blue: number, alpha: number) {
    const { w, h, masks } = sheet;
    const mask = masks[index];
    const left = Math.round(x - w / 2), top = Math.round(y - h / 2);
    if (left < 0 || left + w > width || top < 0 || top + h > height) return;
    const rgb = (red | 0) | (green << 8) | (blue << 16);
    const to = top * width + left;
    for (let k = 0; k < mask.length; k++) {
      const sample = mask[k];
      const at = to + (sample >>> 8);
      const a = (sample & 255) * alpha | 0;
      if (!a) continue;
      if (pixels[at]) blend(at, rgb, a);
      else pixels[at] = rgb | (a << 24);
    }
  }

  const random = (i: number) => {
    const n = Math.sin(i * 71.91) * 44158.55;
    return n - Math.floor(n);
  };

  // Блики во льду движутся вместе с кольцами, на внутренних орбитах быстрее.
  const glints = Array.from({ length: 9 }, (_, i) => ({
    phase: random(i) * Math.PI * 2,
    radius: i % 2 ? 2.15 : 1.78,
    pulse: 3 + random(i + 9) * 4,
  }));

  return (angle: number, pitch: number, flight = 0) => {
    let ox = width / 2, oy = height / 2, R = radius;
    if (origin) {
      // Камера покидает исходный ракурс, пересекает плоскость льда и входит
      // в атмосферу.
      const pan = smooth(flight / .42);
      ox += ((origin.left + origin.width / 2) * ratio - ox) * (1 - pan);
      oy += ((origin.top + origin.height / 2) * ratio - oy) * (1 - pan);
      const approach = clamp(flight / .68) ** 1.48;
      R *= (1.25 * Math.max(width, height) / radius) ** approach;
      const side = pitch < 0 ? -1 : 1;
      pitch = pitch * (1 - smooth(flight / .4)) - side * .24 * smooth((flight - .24) / .29);
      angle += flight * .16 + .45 * approach;
    }
    // Знаки растут вместе с сеткой. Перерисовываем шрифт в целых пикселях,
    // а координаты ячеек меняем плавно, без скачков при смене кегля.
    const spread = (R / radius) ** .63;
    const stepX = w * spread, stepY = h * spread;
    // Кэшируем до 11 кеглей для обоих направлений пролёта.
    const level = Math.min(10, Math.round((spread - 1) * 5));
    const size = Math.round(w * (1 + level / 6));
    const globe = cloudAtlases[level] ??= makeAtlas(width, size, Math.round(size * 1.42), true);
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
        const { x, y, z, size, tint, titan } = moon;
        const cx = ox + (x * cr - (y * cp + z * sp) * sr) * R;
        const cy = oy + (x * sr + (y * cp + z * sp) * cr) * R;
        if (cx < -2 * R * size || cx > width + 2 * R * size || cy < -2 * R * size || cy > height + 2 * R * size) continue;
        const shade = 1 - .82 * eclipse(x, y, z);
        const r = size * R;
        const extent = r * (titan ? 1.55 : 1) + 1;
        for (let j = Math.max(0, Math.floor(cy - extent)); j <= cy + extent && j < height; j++) {
          for (let i = Math.max(0, Math.floor(cx - extent)); i <= cx + extent && i < width; i++) {
            const dx = i + .5 - cx, dy = j + .5 - cy;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const cover = clamp(r - dist + .5);
            const index = j * width + i;
            if (titan && cover < 1 && dist < extent) {
              blend(index, 0xff94bc, Math.round(92 * shade * clamp(1 - (dist - r) / (extent - r)) ** 3));
            }
            if (!cover) continue;
            // Нормаль сферы в системе планеты, затем проекция солнечного луча.
            const u = (dx * cr + dy * sr) / r, v = (dy * cr - dx * sr) / r;
            const n = Math.sqrt(clamp(1 - u * u - v * v));
            const sun = u * sx + v * (sy * cp + sz * sp) + n * (sz * cp - sy * sp);
            const light = shade * smooth((sun - .38) / .41) * (.48 + .52 * n);
            const haze = titan ? .25 * (1 - n) ** 2 : 0;
            const red = Math.min(255, 39 + light * (tint[0] - 39) + haze * 145);
            const green = 27 + light * (tint[1] - 27) + haze * 76;
            const blue = 58 + light * (tint[2] - 58);
            blend(index, red | (green << 8) | (blue << 16), Math.round(255 * cover));
          }
        }
      }
    }

    // Длина дуги единичного полуэллипса. Проекция общая для всех дорожек.
    const da = Math.PI / arcSteps;
    for (let i = 1; i <= arcSteps; i++) {
      const sin = Math.sin((i - .5) * da);
      arc[i] = arc[i - 1] + da * Math.sqrt(sp * sp + cp * cp * sin * sin);
    }

    const flatten = Math.sqrt(q2 * cp * cp + sp * sp);
    // На дальней дуге пропускаем только целиком скрытые планетой знаки.
    const hiddenRadius = Math.max(0, 1 - Math.hypot(ice.w, ice.h) / (2 * R * flatten));
    function drawRings(side: number) {
      for (const [radius, opacity, mark] of tracks) {
        // Единый лавандовый градиент с максимумом на плотном кольце B.
        const sheen = smooth(1 - Math.abs(radius - 1.76) / .63);
        const red = violet[0] + (lavender[0] - violet[0]) * sheen;
        const green = violet[1] + (lavender[1] - violet[1]) * sheen;
        const blue = violet[2] + (lavender[2] - violet[2]) * sheen;
        const spacing = spread * ice.w * (mark === 0 ? 1 : .92) / (radius * R);
        const count = Math.max(1, Math.round(arc[arcSteps] / spacing));
        const step = arc[arcSteps] / count;
        // На обоих стыках отступы двух половин в сумме дают ровно один шаг.
        const phase = radius * 17 % 1;
        const offset = side > 0 ? phase : 1 - phase;
        const drift = angle * 2.4 / radius ** 1.5;
        let segment = 1;
        for (let i = 0; i < count; i++) {
          const distance = (i + offset) * step;
          while (segment < arcSteps && arc[segment] < distance) segment++;
          const start = arc[segment - 1];
          const a = da * (segment - 1 + (distance - start) / (arc[segment] - start));
          const u = Math.cos(a), v = Math.sin(a);
          const px = radius * u, z = radius * v * side;
          if (side < 0 && px * px + (z * sp / flatten) ** 2 < hiddenRadius ** 2) continue;
          const x = (px * cr - z * sp * sr) * R;
          const y = (px * sr + z * sp * cr) * R;
          const shimmer = .94 + .06 * Math.cos(9 * (a * side + drift) + radius * 43);
          if (x + ox < 0 || x + ox > width || y + oy < 0 || y + oy > height) continue;
          const shadow = eclipse(px, 0, z);
          const light = (1 - shadow * .59) * (.82 + .18 * smooth(.5 + side * v * 1.6));
          stamp(ice, ox + x, oy + y, mark, red * light, green * light, blue * light, opacity * shimmer);
        }
      }
    }

    drawMoons(-1);
    drawRings(-1);
    // Убираем дальние кольца и спутники внутри диска до отрисовки облаков и градиента.
    const a = cr * cr + sr * sr / (flatten * flatten);
    const b = cr * sr * (1 - 1 / (flatten * flatten));
    for (let j = Math.max(0, Math.floor(oy - R)); j <= oy + R && j < height; j++) {
      const y = j + .5 - oy;
      const d = a * R * R - y * y / (flatten * flatten);
      if (d <= 0) continue;
      const center = ox - b * y / a;
      const half = Math.sqrt(d) / a;
      const left = Math.max(0, Math.floor(center - half)), right = Math.min(width, Math.ceil(center + half));
      pixels.fill(0, j * width + left, j * width + right);
    }
    const rows = Math.ceil(R / stepY), cols = Math.ceil(R / stepX);
    const clouds = smooth((flight - .28) / .33);
    const drift = stepX * clouds * .32;
    for (let row = -rows; row <= rows; row++) {
      const y = stepY * row;
      if (oy + y < 0 || oy + y >= height) continue;
      for (let col = -cols; col <= cols; col++) {
        const x = stepX * col;
        if (ox + x < 0 || ox + x >= width) continue;
        // Края облаков расходятся от центра, открывая комнату.
        const mist = clouds && smooth((clouds - Math.sqrt((x / width) ** 2 + (y / height) ** 2)) * 1.6);
        if (mist === 1) continue;
        const nx = (x * cr + y * sr) / R;
        const ny = (y * cr - x * sr) / (R * flatten);
        const d = 1 - nx * nx - ny * ny;
        const coverage = clamp(.5 + d * R / (stepX + stepY));
        if (!coverage) continue;
        // Первая точка встречи луча камеры с поверхностью эллипсоида.
        const nz = Math.sqrt(Math.max(0, d));
        const depth = (ny * sp * cp * (1 - q2) + polarRadius * nz) / flatten;
        const py = ny * flatten * cp - depth * sp;
        const pz = ny * flatten * sp + depth * cp;
        const latitude = py / polarRadius;
        const longitude = Math.atan2(nx, pz) - angle;

        // Все пространственные частоты целые по долготе, на шве нет скачка.
        const wave = .015 * Math.sin(longitude * 4 + latitude * 9)
          + .006 * Math.cos(longitude * 7 - latitude * 12);
        const wisps = clouds && clouds * Math.sin(18 * longitude + 33 * latitude + 2 * Math.sin(7 * longitude - latitude * 11));
        const t = latitude + wave + .046 * wisps;
        const grain = .5 + .29 * Math.sin(13 * longitude + 23 * latitude)
          + .21 * Math.cos(9 * longitude - 18 * latitude);
        const variant = Math.min(2, Math.floor(grain * 3));
        let band = 1;
        while (band < belts.length - 1 && t > belts[band][0]) band++;
        const lo = belts[band - 1], hi = belts[band];
        const mix = smooth((t - lo[0]) / (hi[0] - lo[0]));
        const albedo = lo[1] + (hi[1] - lo[1]) * mix;
        let hex = 0;
        if (latitude < -.8) {
          const sector = Math.acos(Math.cos(6 * longitude)) / 6;
          hex = smooth(1 - Math.abs(Math.sqrt(clamp(1 - latitude * latitude)) * Math.cos(sector) - .39) / .055);
        }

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
        const day = smooth((sun + .16) / .45);
        const direct = Math.sqrt(clamp((sun + .16) / 1.16)) * smooth((sun + .16) / .26);
        const limb = .66 + .34 * nz;
        const haze = (1 - nz) ** 4 * day;
        const reflected = (1 - day) * .09 * Math.exp(-8 * latitude * latitude);
        const polar = smooth((-latitude - .65) * 4);
        const light = clamp((.15 + direct * limb * (1 - shadow * .88)) * albedo
          + reflected + .09 * haze + (grain - .5) * .065 + .08 * polar - .11 * hex + .1 * wisps);
        // Общая диагональ для облаков и просветов между ними.
        const gradient = clamp(.48 - (.39 * x + .32 * y) / R);
        const mid = smooth(gradient / .62);
        const high = smooth((gradient - .5) / .5);
        const intensity = .46 + .54 * light;
        const red = (94 + 76 * mid + 84 * high) * intensity;
        const green = (62 + 54 * mid + 113 * high) * intensity;
        const blue = (237 + 18 * mid) * intensity;
        stamp(globe, ox + x + drift * Math.sin(2 * row + col),
          oy + y + drift * Math.sin(col * 3 - row), Math.round(8 * light) * 3 + variant,
          red, green, blue, coverage * (1 - mist));
      }
    }
    drawRings(1);
    drawMoons(1);
    ctx.putImageData(frame, 0, 0);
    ctx.save();
    // Просвет между облаками меняет цвет от освещённого склона к ночи.
    ctx.globalCompositeOperation = 'destination-over';
    const shade = ctx.createRadialGradient(ox - R * .62, oy - R * .52, 0, ox - R * .62, oy - R * .52, R * 1.69);
    shade.addColorStop(0, '#a768f9');
    shade.addColorStop(.26, '#6622cc');
    shade.addColorStop(.53, '#331179');
    shade.addColorStop(.79, '#1c0b46');
    shade.addColorStop(1, '#0d0826');
    ctx.beginPath();
    ctx.ellipse(ox, oy, R, R * flatten, roll, 0, Math.PI * 2);
    ctx.fillStyle = shade;
    // При входе в облака убираем подложку до того, как диск заполнит экран.
    ctx.globalAlpha = 1 - smooth((flight - .30) / .22);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + 2 * w + 'px monospace';
    for (const { phase, radius, pulse } of glints) {
      const a = phase - angle * 2.4 / radius ** 1.5;
      const x = radius * Math.cos(a), y = radius * Math.sin(a) * sp;
      if (Math.sin(a) < 0 && x * x + (y / flatten) ** 2 < 1.1) continue;
      if (satellites.some(m => m.depth > 0 && (m.x - x) ** 2 + (m.y * cp + m.z * sp - y) ** 2 < m.size ** 2)) continue;
      const strength = Math.max(0, Math.cos(angle * pulse + phase * 13)) ** 5;
      if (strength < .08) continue;
      const cx = ox + (x * cr - y * sr) * R;
      const cy = oy + (x * sr + y * cr) * R;
      const light = strength * (1 - eclipse(x, 0, radius * Math.sin(a)));
      const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 3);
      halo.addColorStop(0, '#f3eaffcc');
      halo.addColorStop(.36, '#cebcff55');
      halo.addColorStop(1, '#977bff00');
      ctx.globalAlpha = light;
      ctx.fillStyle = halo;
      ctx.fillRect(cx - w * 3, cy - w * 3, w * 6, w * 6);
      ctx.fillStyle = '#faf6ff';
      ctx.fillText('*', cx, cy + w * .45);
      ctx.globalAlpha = light * .5;
      for (const sign of [-1, 1]) {
        ctx.fillText('-', cx + w * sign, cy);
        ctx.fillText('|', cx, cy + w * 1.15 * sign);
      }
    }
    ctx.restore();
  };
}
