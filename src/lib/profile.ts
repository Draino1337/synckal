/** Профиль: ник, герой, цвет и статус. Хранится в браузере; палитра и список героев — общие с сервером. */
import data from '../../server/profile.json';
import { cached, isSprite, paint, spriteUrl } from './avatars.ts';
import { randomName, store } from './util.ts';

export const COLORS: string[] = data.colors;
/** kind — кто это, names — его ники: первый — имя героя */
export const AVATARS: Record<string, { kind: string; names: string[] }> = data.avatars;

export interface Profile {
  name: string;
  avatar: string; // герой из AVATARS или своя картинка «px:…»
  color?: string; // пока не выбран — сервер подберёт свободный
  status: string; // живёт до закрытия вкладки: вчерашнее «отошёл» никому не нужно
}

const pick = <T,>(list: T[]) => list[(Math.random() * list.length) | 0];
export const randomAvatar = (not?: string) => pick(Object.keys(AVATARS).filter((id) => id !== not));
/** Кубик у поля ника: сначала по порядку ники выбранного героя, потом случайные. Сменил героя — заново. */
let deck = { avatar: '', names: [] as string[] };
export function nextName(avatar: string, now: string) {
  if (deck.avatar !== avatar) deck = { avatar, names: (AVATARS[avatar]?.names ?? []).filter((n) => n !== now) };
  return deck.names.shift() ?? randomName(now);
}
export const randomColor = (not?: string) => pick(COLORS.filter((c) => c !== not));

/** null — человек ещё не представился */
export function loadProfile(): Profile | null {
  const name = store.get('name');
  if (!name) return null;
  let avatar = store.get('avatar') ?? '';
  if (!isSprite(avatar) && !isPicture(avatar)) store.set('avatar', (avatar = randomAvatar()));
  return { name, avatar, color: COLORS.find((c) => c === store.get('color')), status: '' };
}

/** Сохраняем только поменявшееся: в другой вкладке могли тем временем выбрать другого героя. */
export function saveProfile({ name, avatar, color }: Partial<Profile>) {
  if (name) store.set('name', name);
  if (avatar) store.set('avatar', avatar);
  if (color) store.set('color', color);
}

/* ───────── своя картинка ─────────
   Сжимаем до 32×32 точек и 16 цветов прямо в браузере: сама фотография никуда не уходит,
   а картинка в стиле сайта занимает меньше килобайта. «px:» + 16 цветов по 3 знака + «:» + точки по 4 бита в base64. */
const SIDE = 32;
export const isPicture = (avatar?: string) => !!avatar && /^px:[0-9a-f]{48}:[A-Za-z0-9+/]{683}=$/.test(avatar);

const canvas = (size: number) => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  return [cv, g] as const;
};

export async function pictureFrom(file: Blob): Promise<string> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  let size = Math.min(512, Math.max(SIDE, side));
  let [cv, g] = canvas(size);
  g.fillStyle = '#1b1533'; // под прозрачными местами
  g.fillRect(0, 0, size, size);
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
  img.close();
  // уменьшаем вдвое за шаг: сразу до 32 точек браузер выбросил бы большую часть деталей
  while (size > SIDE) {
    size = Math.max(SIDE, size >> 1);
    const [small, sg] = canvas(size);
    sg.drawImage(cv, 0, 0, size, size);
    [cv, g] = [small, sg];
  }
  const rgba = g.getImageData(0, 0, SIDE, SIDE).data;
  const dots = Array.from({ length: SIDE * SIDE }, (_, i) => [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]);

  // палитра: делим самую пёструю группу точек пополам по самому разбросанному каналу, пока групп не станет 16
  const spread = (box: number[][]) =>
    [0, 1, 2].map((ch) => {
      const v = box.map((d) => d[ch]);
      return { ch, by: Math.max(...v) - Math.min(...v) };
    }).sort((a, b) => b.by - a.by)[0];
  const boxes = [dots];
  while (boxes.length < 16) {
    const widest = boxes.map((box, i) => ({ i, ...spread(box) })).sort((a, b) => b.by - a.by)[0];
    if (!widest.by) break;
    const box = [...boxes[widest.i]].sort((a, b) => a[widest.ch] - b[widest.ch]);
    boxes.splice(widest.i, 1, box.slice(0, box.length >> 1), box.slice(box.length >> 1));
  }
  const palette = boxes.map((box) => [0, 1, 2].map((ch) => Math.round(box.reduce((s, d) => s + d[ch], 0) / box.length / 17)));
  const nearest = dots.map((d) => {
    let best = 0;
    let bestBy = Infinity;
    palette.forEach((c, i) => {
      const by = c.reduce((s, v, ch) => s + (v * 17 - d[ch]) ** 2, 0);
      if (by < bestBy) [best, bestBy] = [i, by];
    });
    return best;
  });
  const bytes = Array.from({ length: nearest.length / 2 }, (_, i) => nearest[i * 2] * 16 + nearest[i * 2 + 1]);
  const colors = palette.map((c) => c.map((v) => v.toString(16)).join('')).join('').padEnd(48, '0');
  return `px:${colors}:${btoa(String.fromCharCode(...bytes))}`;
}

const pictureUrl = (avatar: string) =>
  cached(avatar, () =>
    paint(SIDE, (dot) => {
      const bytes = atob(avatar.slice(52));
      for (let i = 0; i < SIDE * SIDE; i++) {
        const c = (bytes.charCodeAt(i >> 1) >> (i % 2 ? 0 : 4)) & 15;
        dot(i % SIDE, Math.floor(i / SIDE), '#' + avatar.slice(3 + c * 3, 6 + c * 3));
      }
    }),
  );

/** null — героя нет (человек зашёл со старой вкладки): рисуем первую букву ника */
export const avatarUrl = (avatar: string | undefined, color: string, closed = false) =>
  isSprite(avatar) ? spriteUrl(avatar!, color, closed) : isPicture(avatar) ? pictureUrl(avatar!) : null;
