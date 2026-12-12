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
        [33, 38],
        [58, 12],
        [68, 42],
        [79, 26],
        [87, 54],
        [94, 13],
      ].map(([x, y], i) => (
        <i key={i} className="night-spark" style={{ left: x + '%', top: y + '%', animationDelay: -i * 1.37 + 's' }} />
      ))}
    </div>
  );
}

// Рисуем на сетке в один пиксель. Хвост, мордочка, экран и буквы сна движутся независимо.
export function CatTV() {
  return (
    <svg className="cat-tv" viewBox="0 0 112 84" shapeRendering="crispEdges" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="crt-light" x2="0" y2="100%">
          <stop stopColor="#302459" />
          <stop offset=".6" stopColor="#594898" />
          <stop offset="1" stopColor="#342c62" />
        </linearGradient>
        <pattern id="crt-lines" width="2" height="2" patternUnits="userSpaceOnUse">
          <path fill="#0a0923" opacity=".3" d="M0 1h2v1H0z" />
        </pattern>
      </defs>
      {/* Тень и ножки */}
      <path fill="#0b0921" opacity=".7" d="M13 78h86v2H13zM25 80h62v1H25z" />
      <path fill="#0a081b" d="M24 71h12v6h-2v2H24zM76 71h12v8H78v-2h-2z" />
      <path fill="#8375b4" d="M26 74h7v3h-7zM79 74h7v3h-7z" />
      {/* Корпус */}
      <path fill="#0b0819" d="M20 23h72v2h3v3h2v42h-2v3h-3v2H20v-2h-3v-3h-2V28h2v-3h3z" />
      <path fill="#68588f" d="M21 25h70v2h3v2h1v40h-2v2h-2v2H21v-2h-2v-2h-2V29h2v-2h2z" />
      <path fill="#af97e6" d="M21 25h69v2h3v2h1v37h-2v2H20v-2h-2V29h2v-2h1z" />
      <path fill="#e0ccff" d="M21 25h69v2H21zM19 27h2v2h-2zM17 29h2v36h-2z" />
      <path fill="#8c76c0" d="M19 65h73v3H19zM91 29h3v37h-3z" />
      <path fill="#433564" d="M21 70h70v2H21zM22 29h51v2h2v2h2v28h-2v2h-2v2H22v-2h-2V31h2z" />
      <path fill="#17102e" d="M25 30h46v2h3v3h1v24h-2v3h-3v1H26v-1h-3v-3h-1V35h1v-3h2z" />
      <path fill="url(#crt-light)" d="M29 33h39v1h3v2h1v21h-1v2h-3v1H29v-1h-3v-2h-1V36h1v-2h3z" />
      <path fill="url(#crt-lines)" d="M26 35h45v23H26z" />
      <path fill="#c6b9ff" opacity=".36" d="M29 34h18v1H29zM27 35h2v2h-2zM26 37h1v7h-1zM61 58h7v1h-7z" />
      <g className="crt-play">
        <path fill="#d2c3ff" d="M44 39h2v1h2v1h2v1h2v1h2v1h2v1h2v3h-2v1h-2v1h-2v1h-2v1h-2v1h-2v1h-2z" />
        <path fill="#fff6ff" d="M44 39h2v1h2v1h-2v12h-2z" />
      </g>
      <path fill="#36294f" d="M78 29h12v36H78z" />
      {[36, 48].map((y) => (
        <g key={y} transform={'translate(84 ' + y + ')'}>
          <path fill="#100c24" d="M-3-5h6v2h2v6H3v2h-6V3h-2v-6h2z" />
          <path fill="#8065b4" d="M-2-4h4v2h2v4H2v2h-4V2h-2v-4h2z" />
          <path fill="#e8d8ff" d="M-2-4h4v1h-4zM-4-2h1v4h-1zM0-2h2v2H0v2h-2V0h2z" />
        </g>
      ))}
      <path fill="#151127" d="M80 55h8v1h-8zM80 58h8v1h-8zM80 61h8v1h-8z" />
      <path fill="#ffcc83" d="M84 66h4v2h-4z" />
      {/* Спящий рыжий кот */}
      <g className="tabby-tail">
        <path fill="#1c1128" d="M78 17h11v2h5v3h4v5h2v9h2v6h3v2h-1v3h-2v1h-5v-2h-3v-4h-2V30h-2v-5H78z" />
        <path fill="#f8944c" d="M80 19h9v2h4v3h3v4h2v10h2v5h3v2h-2v1h-4v-2h-1v-3h-2V29h-2v-4H80z" />
        <path fill="#b5513d" d="M92 28h6v3h-5zM94 35h4v3h-4zM96 41h4v2h-4z" />
        <path fill="#ffe2aa" d="M97 43h6v2h-2v1h-4z" />
      </g>
      <g className="tabby-body">
        <path fill="#1c1128" d="M36 25V13h9v-3h8V8h19v2h7v3h5v4h3v8z" />
        <path fill="#f59448" d="M39 23V15h8v-3h8v-2h16v2h7v3h4v3h3v5z" />
        <path fill="#ffc875" d="M46 12h9v-2h16v2h7v2H46z" />
        <path fill="#c56236" d="M55 10h4v6h-2v-2h-2zM64 10h4v4h-2v4h-2zM73 12h4v4h-2v3h-2z" />
        <path fill="#d4723d" d="M45 21h26v-2h9v2h5v2H45z" />
        <path fill="#ffe1a0" d="M66 22h8v1h-8z" />
      </g>
      <g className="tabby-head">
        <path fill="#21142a" d="M22 18h2V5h4v2h3v2h3v1h11V8h3V6h3V4h3v14h2v5h-3v2h-4v2H29v-2h-5v-2h-2z" />
        <path fill="#ffb25d" d="M24 18h2V7h2v2h3v2h3v1h12v-2h3V8h3v10h2v4h-3v2h-4v1H30v-1h-4v-2h-2z" />
        <path fill="#d55d48" d="M27 10h2v2h2v2h-4zM48 12h2v-2h1v5h-4v-2h1z" />
        <path fill="#cf6437" d="M33 12h3v3h-2v-1h-1zM38 12h3v4h-2v-2h-1zM43 12h3v2h-1v1h-2zM24 18h4v2h-4zM50 18h4v2h-4z" />
        <path fill="#ffe3ad" d="M28 22h5v-1h4v-2h4v2h5v1h4v2h-3v1H30v-1h-2z" />
        <path className="eyes-closed" fill="#351c30" d="M29 18h2v1h3v-1h2v2h-7zM42 18h2v1h3v-1h2v2h-7z" />
        <path className="eyes-open" fill="#301d34" d="M31 16h4v5h-4zM43 16h4v5h-4z" />
        <path className="eyes-open" fill="#fff8cc" d="M31 16h2v2h-2zM43 16h2v2h-2z" />
        <path fill="#73383a" d="M38 20h3v1h-1v1h-1v-1h-1zM36 22h3v1h-3zM40 22h3v1h-3z" />
        <path fill="#ff9380" d="M28 21h4v1h-4zM47 21h4v1h-4z" />
      </g>
      {[23, 53].map((x) => (
        <g key={x} transform={'translate(' + x + ' 22)'}>
          <path fill="#24132c" d="M0 2h2V0h7v2h2v5H9v2H2V7H0z" />
          <path fill="#ffb15b" d="M1 2h2V0h5v2h2v4H1z" />
          <path fill="#ffe7b2" d="M2 4h7v3H2z" />
          <path fill="#d97f50" d="M4 6h1v1H4zM7 6h1v1H7z" />
        </g>
      ))}
      <g className="cat-zzz" fill="#cebafa">
        <path d="M14 11h5v2h-2v1h-1v1h3v1h-5v-2h1v-1h2v-1h-3z" />
        <path d="M6 1h7v2h-2v1h-1v1H9v1h4v2H6V6h1V5h1V4h1V3H6z" />
      </g>
      <path className="cat-heart" fill="#ff99ae" d="M10 6h2V4h3v2h2V4h3v2h2v4h-2v2h-2v2h-1v1h-2v-1h-1v-2h-2v-2h-2z" />
    </svg>
  );
}
