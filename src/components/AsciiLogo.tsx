import { useEffect, useRef, type CSSProperties } from 'react';
import { WINTER } from '../lib/util.ts';

/* Логотип шапки в духе терминала: ASCII-котик и приглашение «divan.watch:~/r/код$», в конце мигает курсор.
   Котик моргает и машет хвостом. Под курсором мыши котик жмурится и машет хвостом быстрее,
   котик и буквы по очереди подпрыгивают волной, а после «$» печатается «cd ~» — ссылка ведёт на главную.
   prefers-reduced-motion — всё неподвижно. */

const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// котик; хвост и мордочка дорисовываются в каждом кадре
const CAT = ['  /\\_/\\   ', ' ( o.o )  ', '  > ^ <   ', ' (")_(")  ', '          '];
const TAIL: [number, number, string][][] = [
  [[8, 3, '_'], [9, 2, '/']],
  [[8, 3, '_'], [9, 3, '~']],
  [[8, 3, '_'], [9, 2, '/']],
  [[8, 3, '~']],
];

/** котик в момент t: моргание, хвост, мордочка под курсором */
export function cat(t: number, hov: boolean, still: boolean) {
  t = Math.max(0, t); // метка кадра rAF бывает раньше t0 — отрицательный индекс сломал бы хвост
  const g = CAT.map((r) => [...r]);
  const tail = still ? TAIL[0] : TAIL[Math.floor(t / (hov ? 130 : 520)) % TAIL.length];
  for (const [x, y, c] of tail) g[y][x] = c;
  // моргает раз в ~3.7 с, иногда дважды подряд
  const p = t % 3700;
  const blink = !still && (p < 140 || (Math.floor(t / 3700) % 3 === 1 && p > 260 && p < 380));
  const eye = hov ? '^' : blink ? '-' : 'o';
  g[1][3] = eye;
  g[1][5] = eye;
  if (hov) g[2][4] = 'w';
  return g;
}

/** под Новый год — маленький красный колпак с помпоном на строке над ушами.
    Лежит поверх текста котика, поэтому сам котик не меняется */
export function CatHat({ className = '' }: { className?: string }) {
  if (!WINTER) return null;
  return (
    <span className={`cat-hat ${className}`} aria-hidden="true">
      {'   '}
      <b>▄▀</b>
      <i>•</i>
    </span>
  );
}

const esc = (c: string) => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c);
const WORD = 'divan';
const ZONE = '.watch';

/** path — где мы: '' на главной, '/r/код' в комнате */
export function AsciiLogo({ path }: { path: string }) {
  const ref = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const el = ref.current!;
    const link = el.closest('a') ?? el;
    const still = calm();
    const t0 = performance.now();
    let hov = false;
    let last = '';
    // котик в 4 строки; глаза и рот — белым. Перерисовываем, только когда кадр поменялся
    const draw = (now: number) => {
      const g = cat(now - t0, hov, still).slice(0, 4);
      const html = g
        .map((r, y) => r.map((c, x) => ((y === 1 && (x === 3 || x === 5)) || (y === 2 && x === 4) ? `<i>${esc(c)}</i>` : esc(c))).join(''))
        .join('\n');
      if (html !== last) el.innerHTML = last = html;
    };
    draw(t0);
    if (still) return;

    const on = () => (hov = true);
    const off = () => (hov = false);
    const events = { pointerenter: on, pointerleave: off, focus: on, blur: off };
    for (const [name, fn] of Object.entries(events)) link.addEventListener(name, fn);
    let raf = 0;
    let prev = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - prev < (hov ? 60 : 120)) return;
      prev = now;
      draw(now);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      for (const [name, fn] of Object.entries(events)) link.removeEventListener(name, fn);
    };
  }, []);

  // --i — очередь в волне: котик первый, за ним буквы
  return (
    <>
      <span className="logo-cat" style={{ '--i': 0 } as CSSProperties}>
        <pre ref={ref} className="alogo" />
        <CatHat className="alogo" />
      </span>
      <span className="logo-word">
        {[...WORD + ZONE].map((c, i) => (
          <span key={i} className={i < WORD.length ? undefined : 'z'} style={{ '--i': i + 1 } as CSSProperties}>
            {c}
          </span>
        ))}
        <span className="logo-path">:~{path}$</span>
        <span className="logo-cmd"> cd ~</span>
        <i className="caret" />
      </span>
    </>
  );
}
