import type { RefObject, CSSProperties } from 'react';
import { LogoWord } from './LogoWord.tsx';

/* Логотип шапки в духе терминала: ASCII-котик, «divan.watch» светящимися квадратиками (LogoWord),
   за ним «:~/r/код$» и мигающий курсор.
   Котик моргает и машет хвостом. Под курсором мыши котик жмурится и машет хвостом быстрее,
   котик и буквы по очереди подпрыгивают волной, а после «$» печатается «cd ~» — ссылка ведёт на главную.
   prefers-reduced-motion — всё неподвижно. */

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

export function AsciiLogo({ path, face }: { path: string; face: RefObject<HTMLPreElement | null> }) {
  // --i — очередь в волне: котик первый, за ним буквы (их волну рисует LogoWord)
  return (
    <>
      <span className="logo-cat" style={{ '--i': 0 } as CSSProperties}>
        <pre ref={face} className="alogo" />
      </span>
      <LogoWord />
      <span className="logo-tail">
        <span className="logo-path">:~{path}$</span>
        <span className="logo-cmd"> cd ~</span>
        <i className="caret" />
      </span>
    </>
  );
}
