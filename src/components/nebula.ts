// Неподвижный слой за звёздами. Рисуем в пиксельной сетке один раз при загрузке.
export function paintNebula(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  const pixels = ctx.createImageData(width, height);
  let seed = 847;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grid = Float32Array.from({ length: 65536 }, random);
  const value = (x: number, y: number) => grid[(x & 255) + ((y & 255) << 8)];
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const noise = (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = smooth(x - i),
      v = smooth(y - j);
    return mix(mix(value(i, j), value(i + 1, j), u), mix(value(i, j + 1), value(i + 1, j + 1), u), v);
  };
  const mist = (x: number, y: number) => {
    let sum = 0;
    let weight = 1;
    for (let size = 1; size <= 64; size *= 2) {
      sum += (noise(x * size, y * size) - 0.5) * weight;
      weight *= 0.59;
    }
    return sum;
  };
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = col / width,
        y = row / height;
      // Две дуги обходят тёмную середину, где находятся заголовок и сцена.
      const warp = mist(x * 4 + 12, y * 3);
      const dust = mist(x * 7 + warp, y * 6 + warp);
      const d = y + warp * 0.15 + dust * 0.06;
      const upper = (d - 0.12 - 0.25 * (1 - x) ** 2) * 6;
      const lower = (d - 0.81 - 0.38 * x * x) * 6;
      const violet = Math.exp(-upper * upper) * (0.14 + x) + Math.exp(-lower * lower) * (1.1 - x);
      const cloud = violet * Math.max(0.05, 0.52 + dust * 1.45 + warp * 0.45);
      const blue = Math.exp(-((d - 0.92 + x * 0.7) ** 2) * 12) * (0.6 + warp);
      const pink = Math.max(0, cloud * (noise(x * 5, y * 4 + 18) - 0.34));
      // Тёплые прожилки в самых плотных облаках и холодная дымка по их краям, чтобы небо не было одноцветным.
      const ember = Math.max(0, cloud - 0.62) * Math.max(0, noise(x * 9 + 31, y * 8) - 0.35);
      const frost = Math.max(0, 0.34 - Math.abs(cloud - 0.34)) * Math.max(0, noise(x * 3 + 7, y * 3 + 40) - 0.42);
      const grain = random() * 2;
      const i = 4 * (row * width + col);
      pixels.data[i] = 9 + cloud * 62 + pink * 92 + ember * 150 + blue * 8 + grain;
      pixels.data[i + 1] = 8 + cloud * 32 + pink * 6 + ember * 62 + frost * 150 + blue * 13 + grain;
      pixels.data[i + 2] = 24 + cloud * 113 + pink * 20 + frost * 210 + blue * 44 + violet * 18 + grain;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
