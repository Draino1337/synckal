/** Личные настройки комнаты: у каждого свои, хранятся в браузере. */
import { useSyncExternalStore } from 'react';
import { store } from './util.ts';

const DEFAULTS = {
  text: 'm' as 's' | 'm' | 'l', // размер текста в чате
  sound: false, // сигнал о чужом сообщении
  visits: true, // «заходит» и «выходит» в чате
  light: true, // подсветка вокруг видео
  festive: true, // снег и гирлянда
};
export type Prefs = typeof DEFAULTS;

const read = (): Prefs => {
  try {
    return { ...DEFAULTS, ...JSON.parse(store.get('prefs') ?? '{}') };
  } catch {
    return DEFAULTS;
  }
};
let prefs = read();
const listeners = new Set<() => void>();
// настройку поменяли в другой вкладке
window.addEventListener('storage', (e) => {
  if (e.key !== 'synckal:prefs') return;
  prefs = read();
  listeners.forEach((cb) => cb());
});
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs = { ...prefs, [key]: value };
  store.set('prefs', JSON.stringify(prefs));
  listeners.forEach((cb) => cb());
}
export const usePrefs = () => useSyncExternalStore(subscribe, () => prefs);
