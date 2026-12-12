import { useEffect, useRef } from 'react';

// Пейзаж рисуем один раз в низком разрешении. У каждого зрителя одни и те же звёзды и силуэты.
export function NightSky() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d');
    if (!ctx) return;
    let seed = 713;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const w = 480,
      h = 270;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#090913');
    sky.addColorStop(0.38, '#141329');
    sky.addColorStop(0.72, '#29204a');
    sky.addColorStop(1, '#745492');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Далёкая россыпь звёзд, центр оставляем под надпись.
    for (let i = 0; i < 375; i++) {
      const x = Math.floor(random() * w),
        y = Math.floor(random() * 213);
      const away = Math.abs(x - w / 2);
      if (away < 108 && y > 127) continue;
      ctx.fillStyle = random() < 0.15 ? '#ffcb90' : '#d9d5ff';
      ctx.globalAlpha = (0.18 + random() ** 3 * 0.76) * (1 - y / 340);
      ctx.fillRect(x, y, 1, 1);
    }
    // Дымка у горизонта.
    for (let i = 0; i < 85; i++) {
      ctx.globalAlpha = random() * 0.085;
      ctx.fillStyle = '#d7acf4';
      ctx.fillRect(Math.floor(random() * w), Math.floor(164 + random() * 80), Math.floor(6 + random() * 44), 1);
    }
    ctx.globalAlpha = 1;

    const ridge = (color: string, points: number[], height: number) => {
      ctx.fillStyle = color;
      let noise = 0;
      for (let x = 0; x < w; x++) {
        const f = (x / w) * (points.length - 1);
        const index = Math.floor(f);
        noise = noise * 0.8 + (random() - 0.5) * 3;
        const y = Math.round(points[index] + (f - index) * (points[index + 1] - points[index]) + noise);
        ctx.fillRect(x, y, 1, h - y);
        if (!height || random() < 0.66) continue;
        const size = Math.round((0.22 + random() ** 2) * height * (0.3 + Math.abs(x - 240) / 290));
        for (let j = 0; j < size; j++) {
          const tier = (j % Math.ceil(size / 4)) / Math.ceil(size / 4);
          const dx = Math.floor(j * (0.11 + tier * 0.14));
          ctx.fillRect(x - dx, y - size + j, 2 * dx + 1, 1);
        }
      }
    };
    ridge('#332955', [183, 162, 188, 179, 201, 214, 229, 222, 210, 187, 173, 190, 153], 0);
    ridge('#251f43', [172, 193, 182, 203, 227, 239, 246, 230, 211, 195, 208, 181, 176], 0);
    ridge('#191631', [187, 203, 211, 234, 240, 250, 237, 218, 199, 191], 13);
    ridge('#100f22', [205, 211, 233, 251, 257, 252, 243, 219, 215], 26);
    ridge('#090913', [218, 244, 251, 264, 270, 265, 249, 245, 213], 42);
  }, []);
  return (
    <div className="night-sky" aria-hidden="true">
      <canvas ref={canvas} width={480} height={270} />
      <i className="meteor" />
      {[
        [9, 32],
        [17, 52],
        [23, 19],
        [36, 25],
        [58, 12],
        [73, 65],
        [79, 26],
        [87, 54],
        [94, 13],
      ].map(([x, y], i) => (
        <i key={i} className="night-spark" style={{ left: x + '%', top: y + '%', animationDelay: -i * 1.37 + 's' }} />
      ))}
    </div>
  );
}
