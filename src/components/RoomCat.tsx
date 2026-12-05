import { useEffect, useRef } from 'react';
import { cat, CatHat } from './AsciiLogo.tsx';
import type { Pet, User } from '../lib/room.ts';

const HELLO = 4000; // мс радуется новому гостю
const SNORE = ['z', 'zz', 'zzZ', ''];
const PET = 1500; // мс мурчит после поглаживания
const PURR = ['♥', 'мрр'];
const YAWN = 1600; // мс зевает, когда видео остановилось, — потом засыпает
const PERK = 1200; // мс таращится на новое сообщение в чате

/**
 * Котик под видео (тот же, что в логотипе): спит на паузе, не спит, пока играет, радуется новому гостю,
 * зевает перед сном и поднимает глаза на новое сообщение в чате. Гладят его все вместе: поглаживание
 * уходит на сервер, котик мурлычет у всех, а сердечко у ушей — цветом того, кто гладит.
 */
export function RoomCat({ playing, users, pet, onPet, msg }: { playing: boolean; users: User[]; pet: Pet | null; onPet: () => void; msg?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const known = useRef<Set<string> | null>(null); // подключения, которые уже видели
  const helloUntil = useRef(0);
  const petUntil = useRef(0);
  const petColor = useRef(''); // цвет того, кто гладил последним
  const markEl = useRef<HTMLElement>(null);
  const petSent = useRef(0);
  const yawnUntil = useRef(0);
  const perkUntil = useRef(0);

  // гладим у себя сразу, а на сервер — не чаще раза в секунду: водить мышью можно непрерывно
  const stroke = () => {
    petUntil.current = Date.now() + PET;
    if (Date.now() - petSent.current < 1000) return;
    petSent.current = Date.now();
    onPet();
  };

  useEffect(() => {
    if (!pet) return;
    petUntil.current = Date.now() + PET;
    petColor.current = pet.color;
  }, [pet]);

  // первое значение — то, что уже было при входе: на него не реагируем
  const firstMsg = useRef(msg);
  useEffect(() => {
    if (msg !== firstMsg.current) perkUntil.current = Date.now() + PERK;
  }, [msg]);

  const wasPlaying = useRef(playing);
  useEffect(() => {
    if (wasPlaying.current && !playing) yawnUntil.current = Date.now() + YAWN;
    wasPlaying.current = playing;
  }, [playing]);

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
      const now = Date.now();
      const petted = now < petUntil.current;
      const happy = petted || now < helloUntil.current;
      const yawn = !happy && now < yawnUntil.current;
      const perk = !happy && !yawn && now < perkUntil.current;
      const sleep = !happy && !yawn && !perk && !playing;
      const g = cat(t, happy, still || sleep || yawn);
      if (sleep || yawn) g[1][3] = g[1][5] = '-';
      if (yawn) g[2][4] = 'O';
      if (perk) g[1][3] = g[1][5] = 'O';
      const mark = petted
        ? PURR[still ? 0 : Math.floor(t / 400) % PURR.length]
        : happy
          ? '♥'
          : perk
            ? '!'
            : sleep
              ? SNORE[still ? 0 : Math.floor(t / 700) % SNORE.length]
              : '';
      const rows = g.slice(0, 4).map((r) => r.join(''));
      rows[0] = rows[0].slice(0, 8); // справа от ушей — значок, отдельным элементом
      el.current!.textContent = rows.join('\n');
      markEl.current!.textContent = mark;
      markEl.current!.style.color = petted ? petColor.current : '';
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
      onClick={stroke}
      onPointerMove={stroke}
    >
      <span ref={el} aria-hidden="true" />
      <b ref={markEl} className="cat-mark" aria-hidden="true" />
      <CatHat />
    </button>
  );
}
