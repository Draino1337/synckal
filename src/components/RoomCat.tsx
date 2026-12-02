import { useEffect, useRef } from 'react';
import { cat } from './AsciiLogo.tsx';
import type { User } from '../lib/room.ts';

const HELLO = 4000; // мс радуется новому гостю
const SNORE = ['z', 'zz', 'zzZ', ''];
const PET = 1500; // мс мурчит после поглаживания
const PURR = ['♥', 'мрр'];

/**
 * Котик под видео (тот же, что в логотипе): спит на паузе, не спит, пока играет, радуется новому гостю.
 * Его можно погладить — мышью, пальцем или с клавиатуры; видно это только тебе.
 */
export function RoomCat({ playing, users }: { playing: boolean; users: User[] }) {
  const el = useRef<HTMLSpanElement>(null);
  const known = useRef<Set<string> | null>(null); // подключения, которые уже видели
  const helloUntil = useRef(0);
  const petUntil = useRef(0);
  const pet = () => {
    petUntil.current = Date.now() + PET;
  };

  useEffect(() => {
    // те, кто был в комнате, когда зашли мы, — не новые
    const first = !known.current;
    const seen = (known.current ??= new Set());
    // новый человек — ни одного знакомого подключения: вторая вкладка того же человека не в счёт
    const guest = users.some((u) => !u.ids.some((id) => seen.has(id)));
    users.forEach((u) => u.ids.forEach((id) => seen.add(id)));
    if (guest && !first) helloUntil.current = Date.now() + HELLO;
  }, [users]);

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = () => {
      const t = performance.now();
      const petted = Date.now() < petUntil.current;
      const happy = petted || Date.now() < helloUntil.current;
      const sleep = !happy && !playing;
      const g = cat(t, happy, still || sleep);
      if (sleep) g[1][3] = g[1][5] = '-';
      const mark = petted
        ? PURR[still ? 0 : Math.floor(t / 400) % PURR.length]
        : happy
          ? '♥'
          : sleep
            ? SNORE[still ? 0 : Math.floor(t / 700) % SNORE.length]
            : '';
      const rows = g.slice(0, 4).map((r) => r.join(''));
      rows[0] = rows[0].slice(0, 8) + mark; // значок справа от ушей
      el.current!.textContent = rows.join('\n');
    };
    draw();
    const id = setInterval(draw, 130);
    return () => clearInterval(id);
  }, [playing]);

  return (
    <button
      type="button"
      className="room-cat"
      aria-label="Погладить котика"
      title="Погладить"
      // фокус мышью не забираем: иначе пробел после поглаживания гладил бы дальше вместо паузы
      onMouseDown={(e) => e.preventDefault()}
      onClick={pet}
      onPointerMove={pet}
    >
      <span ref={el} aria-hidden="true" />
    </button>
  );
}
