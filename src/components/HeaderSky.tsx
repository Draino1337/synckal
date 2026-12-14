import { useEffect, useRef, type RefObject } from 'react';
import { cat } from './AsciiLogo.tsx';
import { comet, glow, saucer, sky, spark } from './headerSkyArt.ts';
import './headerSky.css';

const { sin, cos, PI, round } = Math;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const esc = (c: string) => c === '<' ? '&lt;' : c === '>' ? '&gt;' : c;

function burst(ctx: CanvasRenderingContext2D, x: number, y: number, p: number) {
  if (p <= 0 || p >= 1) return;
  const r = 4 + 21 * p;
  ctx.globalAlpha = 1 - p;
  for (let i = 0; i < 9; i++) {
    const a = i * PI * 2 / 9;
    spark(ctx, x + r * cos(a), y + r * .7 * sin(a), i % 2, i % 2 ? '#ffc488' : '#d6aaff');
  }
  ctx.globalAlpha = 1;
}

// Одна шкала времени и одна система координат для лапки, головы кометы и её следа.
function animate(header: HTMLElement, face: HTMLPreElement, button: HTMLButtonElement, ufo: HTMLButtonElement,
                 canvas: HTMLCanvasElement, message: HTMLElement) {
  const ctx = canvas.getContext('2d')!;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const link = face.closest('a')!;
  let width = 0, height = 0, left = 0, space = 0, home = 0, cell = 0;
  let t = 0, start = 1.6, last = performance.now(), raf = 0;
  let found = -100, ufoX = 0, hovering = false;
  let lastFace = '';
  const draw = () => {
    const mid = round(height / 2);
    const wide = space >= 290;
    const elapsed = t - start;
    const active = elapsed >= 0 && elapsed < 5.2;
    const p = active ? elapsed : -1;
    const catchTime = p - 2.8;
    const holding = catchTime >= 0 && catchTime < 1.05;
    const away = wide && p >= .52 && p < 4.84;
    const walk = ease((p - .6) / 1.1) * (1 - ease((p - 3.9) / .85));
    const walking = away && walk > 0 && walk < 1;
    const step = walking ? Math.sin(p * 20) : 0;
    const reach = ease((p - 2.48) / .32) * (1 - ease((p - 3.1) / .65));
    const jump = Math.sin(PI * clamp((p - 2.48) / .64));
    const x = away ? round(left + 25 + Math.min(120, space * .13) * walk) : home;
    const dy = -round(3 * Math.abs(step) + jump * 5) + round(3 * sin(PI * clamp((p - 2.1) / .38)));
    const y = mid + dy;
    const fade = wide && active ? Math.min(1, Math.abs(p - .52) * 4, Math.abs(p - 4.84) * 4) : 1;
    const watching = p > .65 && p < 2.8;
    const rows = cat(t * 1000, holding || (!active && hovering), media.matches).slice(0, 4);
    if (watching) {
      rows[1] = [...(p < 2.25 ? ' (  o.o)  ' : ' ( O.O )  ')];
      rows[2][4] = '·';
    }
    if (walking) rows[3] = [...(step > 0 ? '  (")_")_/' : ' ("_ (")_~')];
    if (reach > 0 || holding) {
      rows[2][6] = '─';
      rows[3] = [...' (")____/ '];
    }
    const html = rows.map((row, j) => row.map((ch, i) =>
      (j === 1 && 'oO^-'.includes(ch)) || (j === 2 && i === 4) ? '<i>' + esc(ch) + '</i>' : esc(ch)
    ).join('')).join('\n');
    if (html !== lastFace) face.innerHTML = lastFace = html;
    face.style.transform = active ? 'translate(' + (x - home) + 'px,' + dy + 'px) scale(' + fade + ')' : '';
    face.parentElement!.classList.toggle('is-hunting', active);

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(left, 0);
    sky(ctx, space, height, t);
    ctx.restore();
    if (away) {
      spark(ctx, home, mid, 4, '#c6b6ff');
      glow(ctx, home, mid, 12, '#9469ed88');
      // Приглушаем звёзды прямо под мордочкой.
      glow(ctx, x, y, 32, '#080712fa');
    }
    if (wide && active) {
      burst(ctx, home, mid, (p - .34) * 2);
      burst(ctx, left + 25, mid, (p - .52) * 2);
      burst(ctx, left + 25, mid, (p - 4.58) * 2);
      burst(ctx, home, mid, (p - 4.84) * 2.8);
    }

    const pawX = x + round(cell * 3 + reach * 10);
    const pawY = y + 4 - round(reach * 10);
    if (p >= .75 && p < 3.85) {
      const f = clamp((p - .75) / 2.05);
      const launch = left + space - 12;
      // На узких экранах пролетаем вдоль верхнего края букв и приземляемся у логотипа.
      const cx = f === 1 ? pawX + 4 : launch + (pawX + 4 - launch) * (1 - (1 - f) ** 1.45);
      const cy = f === 1 ? pawY - 4 : wide ? 14 + 13 * sin(f * PI) + (pawY - 18) * f ** 5 : 5 + 4 * f;
      const opacity = clamp((p - .75) * 4) * clamp((3.85 - p) * 4);
      ctx.globalAlpha = opacity;
      const length = Math.floor(Math.min(140, launch - cx) * (1 - clamp(catchTime * 4)) / 2) * 2;
      comet(ctx, cx, cy, length, t);
      ctx.globalAlpha = 1;
      burst(ctx, cx, cy, catchTime * 1.55);
      if (reach || holding) {
        // Поднимает переднюю лапку, прижимает звезду к себе.
        for (let i = 0; i <= 10; i++) {
          ctx.fillStyle = '#ccbafa';
          ctx.fillRect(round(x + 2 * cell + (pawX - x - 2 * cell) * i / 10), round(y + 4 + (pawY - y - 4) * i / 10), 3, 2);
        }
        ctx.fillStyle = '#f3e5ff';
        ctx.fillRect(pawX - 3, pawY - 2, 7, 5);
        ctx.fillRect(pawX - 2, pawY - 3, 5, 7);
        ctx.fillStyle = '#ff99be';
        ctx.fillRect(pawX - 1, pawY - 1, 3, 3);
      }
    }
    if (p >= 3.1 && p < 4.1) {
      ctx.globalAlpha = clamp((4.1 - p) * 3);
      ctx.fillStyle = '#ff9bbb';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('♥', x - 25, round(19 - (p - 3.1) * 9));
      ctx.globalAlpha = 1;
    }

    // Редкий пролёт. В фокусе тарелка ждёт на месте, чтобы её можно было поймать с клавиатуры.
    const pass = (t + 43) % 52;
    const caught = t - found;
    const visible = space >= 42 && pass < 8 && caught > 9 && !media.matches;
    if (ufo.hidden !== !visible) ufo.hidden = !visible;
    if (visible) {
      if (!ufo.matches(':focus-visible, :hover')) ufoX = round(21 + (space - 42) * ease(pass / 8));
      ufo.style.left = left + ufoX - 21 + 'px';
      saucer(ctx, left + ufoX, mid + 5 * sin(t * 3), t);
    }
    if (caught < 1.8) {
      glow(ctx, left + space / 2, mid, 72, '#0d0c19');
      burst(ctx, left + ufoX, mid, caught * 1.5);
      ctx.globalAlpha = clamp((1.8 - caught) * 3);
      ctx.font = 'bold 12px monospace';
      ctx.fillStyle = '#b2ffe6';
      ctx.textAlign = 'center';
      const label = space > 125 ? '✦ НЛО поймано!' : '✦ +1';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090916';
      ctx.strokeText(label, left + space / 2, mid + 4);
      ctx.fillText(label, left + space / 2, mid + 4);
      ctx.textAlign = 'start';
      ctx.globalAlpha = 1;
    }
  };

  const resize = () => {
    width = canvas.width = header.clientWidth;
    height = canvas.height = header.clientHeight;
    space = button.offsetWidth;
    left = button.offsetLeft;
    cell = face.offsetWidth / 10;
    home = round(face.parentElement!.offsetLeft + 4.5 * cell);
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(header);
  observer.observe(button);
  observer.observe(face);
  const tick = (now: number) => {
    if (media.matches || document.hidden) return;
    raf = requestAnimationFrame(tick);
    if (now - last < 1000 / 32) return;
    t += Math.min(.08, (now - last) / 1000);
    last = now;
    if (t > start + 22) start = t;
    draw();
  };
  const reset = () => {
    cancelAnimationFrame(raf);
    last = performance.now();
    if (media.matches) {
      t = 0;
      start = 1.6;
      found = -100;
    }
    button.disabled = media.matches;
    resize();
    if (!document.hidden && !media.matches) raf = requestAnimationFrame(tick);
  };
  const play = () => {
    if (t < start || t - start >= 5.2) start = t;
  };
  const capture = () => {
    found = t;
    message.textContent = 'НЛО поймано!';
    if (ufo.matches(':focus-visible')) button.focus();
    draw();
  };
  const on = () => { hovering = true; };
  const off = () => { hovering = false; };
  const events = { pointerenter: on, pointerleave: off, focus: on, blur: off };
  for (const [name, fn] of Object.entries(events)) link.addEventListener(name, fn);
  button.addEventListener('click', play);
  ufo.addEventListener('click', capture);
  document.addEventListener('visibilitychange', reset);
  media.addEventListener('change', reset);
  reset();
  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    for (const [name, fn] of Object.entries(events)) link.removeEventListener(name, fn);
    button.removeEventListener('click', play);
    ufo.removeEventListener('click', capture);
    document.removeEventListener('visibilitychange', reset);
    media.removeEventListener('change', reset);
  };
}

export function HeaderSky({ face }: { face: RefObject<HTMLPreElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const ufo = useRef<HTMLButtonElement>(null);
  const message = useRef<HTMLSpanElement>(null);
  useEffect(() => animate(canvas.current!.parentElement!, face.current!, button.current!, ufo.current!, canvas.current!, message.current!), [face]);
  return (
    <>
      <button ref={button} type="button" className="hdr-sky" aria-label="Запустить комету для кота" title="Запустить комету для кота" />
      <canvas ref={canvas} className="hdr-space" aria-hidden="true" />
      <button ref={ufo} type="button" className="hdr-ufo" aria-label="Поймать НЛО" hidden />
      <span ref={message} className="sr-only" role="status" />
    </>
  );
}
