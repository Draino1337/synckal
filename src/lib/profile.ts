/** Профиль: ник, аватар и статус. Список котов общий с сервером. */
import { useEffect, useRef } from 'react';
import data from '../../server/profile.json';
import { isSprite } from './avatars.ts';
import { randomName, store } from './util.ts';

export const AVATARS: Record<string, { alt: string; names: string[] }> = data.avatars;

export interface Profile {
  name: string;
  avatar: string; // ключ из AVATARS
  status: string; // живёт до закрытия вкладки: вчерашнее «отошёл» никому не нужно
}

const pick = <T,>(list: T[]) => list[(Math.random() * list.length) | 0];
export const randomAvatar = (not?: string) => pick(Object.keys(AVATARS).filter((id) => id !== not));

/** У каждого окна своя очередь. Смена героя начинает её заново, даже если кубик ещё не нажимали. */
export function useNextName(avatar: string, current: string) {
  const names = AVATARS[avatar].names;
  const remaining = useRef<string[]>([]);
  useEffect(() => {
    remaining.current = names;
  }, [names]);
  return () => {
    const now = current.trim();
    const [next, ...rest] = remaining.current.filter((name) => name !== now);
    remaining.current = rest;
    return next ?? randomName(now, ...names);
  };
}

/** null — человек ещё не представился */
export function loadProfile(): Profile | null {
  store.set('picture', null); // Убираем старую копию загруженной аватарки.
  const name = store.get('name');
  if (!name) return null;
  let avatar = store.get('avatar') ?? '';
  if (!isSprite(avatar)) store.set('avatar', (avatar = randomAvatar()));
  return { name, avatar, status: '' };
}

/** Сохраняем только поменявшееся: в другой вкладке могли тем временем выбрать другого героя. */
export function saveProfile({ name, avatar }: Partial<Profile>) {
  if (name) store.set('name', name);
  if (avatar) store.set('avatar', avatar);
}
