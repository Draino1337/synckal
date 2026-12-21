import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { ChatMsg, RoomState, User } from '../lib/room.ts';
import { avatarUrl, isPicture } from '../lib/profile.ts';
import { headTop } from '../lib/avatars.ts';
import { thumb, WINTER } from '../lib/util.ts';
import { Icon } from './Icon.tsx';

/* Диван комнаты: каждый участник сидит на нём своим героем. Комната и диван нарисованы на холсте
   крупными пикселями (1 точка = PX css-пикселя, как у героев), люди и кнопки — обычные элементы поверх. */
const PX = 2;
const H = 69; // высота сцены в точках; нижние 14 — под ники в две строки
const ARM = 9; // подлокотник
const SEATS = 6; // больше на диван не помещается — остальные в списке
const LAMP = 17; // место под торшер справа
const HERO = 24;
const HEAD = 20; // строка, с которой начинается герой
const SAY_MS = 4500;

interface Layout {
  w: number; // ширина сцены, точек
  lamp: boolean; // торшер помещается
  x: number; // левый край дивана
  seat: number; // ширина одного места
}

function layout(width: number, seats: number): Layout {
  const w = Math.ceil(width / PX);
  const fit = (free: number) => Math.min(48, Math.floor((free - ARM * 2 - 4) / seats));
  // людям тесно — торшер уступает место никам
  const lamp = fit(w - LAMP) >= 34;
  const free = lamp ? w - LAMP : w;
  const seat = fit(free);
  return { w, lamp, seat, x: Math.floor((free - seat * seats - ARM * 2) / 2) };
}

/** Комната ночью: окно, картина, торшер, ковёр и диван на нужное число мест. */
function paintRoom(cv: HTMLCanvasElement, { w, lamp, x, seat }: Layout, seats: number) {
  cv.width = w;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const box = (c: string, bx: number, by: number, bw: number, bh: number) => {
    g.fillStyle = c;
    g.fillRect(bx, by, bw, bh);
  };
  const FLOOR = 50;
  // обои в тонкую полоску, плинтус, доски
  box('#1c1538', 0, 0, w, FLOOR);
  for (let i = 0; i < w; i += 9) box('#211941', i, 0, 4, FLOOR);
  for (let i = 6; i < w; i += 9) for (let y = 4; y < FLOOR; y += 9) box('#2a2050', i, y + (i % 2) * 4, 1, 1);
  box('#30245c', 0, FLOOR - 2, w, 1);
  box('#251b49', 0, FLOOR - 1, w, 1);
  box('#120d24', 0, FLOOR, w, H - FLOOR);
  for (let y = FLOOR + 4; y < H; y += 5) box('#1a1232', 0, y, w, 1);

  // окно: ночь, месяц и звёзды; зимой на раме снег
  const wx = Math.round(w * 0.62) - 19;
  box('#1a1236', wx - 3, 1, 43, 23);
  box('#46367c', wx - 2, 1, 41, 22);
  box('#0c1233', wx, 3, 37, 18);
  box('#131b4a', wx, 13, 37, 8);
  box('#1d2660', wx, 18, 37, 3);
  for (const [sx, sy, c] of [[3, 5, 0], [9, 10, 1], [14, 5, 0], [22, 8, 0], [32, 15, 1], [6, 16, 0], [25, 17, 0], [12, 14, 0]]) box(c ? '#ffffff' : '#a99fe0', wx + sx, sy, 1, 1);
  for (const [my, from, len] of [[4, 28, 4], [5, 30, 3], [6, 31, 3], [7, 31, 3], [8, 31, 3], [9, 30, 3], [10, 27, 5]]) box('#fff0cf', wx + from, my, len, 1);
  box('#46367c', wx + 18, 3, 1, 18);
  box('#6a54b0', wx - 2, 1, 41, 1);
  if (WINTER) {
    for (const [sx, len, h] of [[0, 9, 1], [2, 5, 2], [15, 3, 1], [19, 12, 1], [21, 7, 2], [34, 3, 2]]) box('#eef0ff', wx + sx, 21 - h, len, h);
    box('#c9cff5', wx - 2, 21, 41, 1);
  }
  // картина с Сатурном
  const px = Math.round(w * 0.19) - 11;
  box('#5c4224', px, 3, 23, 17);
  box('#a47a42', px, 3, 23, 1);
  box('#8d6a3a', px + 1, 4, 21, 15);
  box('#160c34', px + 2, 5, 19, 13);
  for (const [sx, sy] of [[4, 7], [17, 8], [6, 15], [18, 15]]) box('#a99fe0', px + sx, sy, 1, 1);
  for (const [i, half] of [2, 3, 4, 4, 4, 3, 2].entries()) box(i < 2 ? '#d6c4ff' : i < 5 ? '#a98bf0' : '#7a5cc8', px + 11 - half, 8 + i, half * 2 + 1, 1);
  box('#ffd99a', px + 4, 12, 15, 1);
  box('#c99a5a', px + 5, 13, 13, 1);

  const end = x + ARM * 2 + seat * seats;
  // торшер: тёплый круг света на стене и полу
  const lx = Math.min(w - 9, end + 8);
  const glow = g.createRadialGradient(lx, 15, 2, lx, 15, 46);
  glow.addColorStop(0, '#ffc36a78');
  glow.addColorStop(0.4, '#ff9d5a28');
  glow.addColorStop(1, '#ff9d5a00');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, H);
  if (lamp) {
    box('#7d5834', lx, 18, 1, 35);
    box('#54391f', lx + 1, 18, 1, 35);
    box('#7d5834', lx - 3, 53, 8, 1);
    box('#54391f', lx - 4, 54, 10, 1);
    for (let i = 0; i < 9; i++) box(i < 2 ? '#fff0c4' : i < 6 ? '#ffcf7c' : '#f0a552', lx - 3 - (i >> 1), 9 + i, 8 + (i >> 1) * 2, 1);
  }

  // ковёр
  box('#2c1c50', x + 4, 55, end - x - 8, 13);
  box('#3d2769', x + 5, 56, end - x - 10, 11);
  box('#52378a', x + 8, 58, end - x - 16, 1);
  box('#52378a', x + 8, 64, end - x - 16, 1);

  // диван: спинка и сиденье по местам, снизу царга и ножки
  box('#1a1138', x + 1, 27, end - x - 2, 26);
  for (let i = 0; i < seats; i++) {
    const sx = x + ARM + i * seat;
    const sw = seat - 1;
    box('#4a358c', sx, 26, sw, 16);
    box('#7b60cc', sx + 2, 24, sw - 4, 1);
    box('#5f47ad', sx + 1, 25, sw - 2, 2);
    box('#543d9c', sx, 27, sw, 3);
    box('#3f2d7c', sx, 38, sw, 4);
    // пуговицы стёжки
    for (const k of [0.25, 0.5, 0.75]) {
      const bx = sx + Math.round((sw - 1) * k);
      box('#2f2162', bx, 33, 1, 1);
      box('#6a50bb', bx, 32, 1, 1);
    }
    box('#8a6fdc', sx + 1, 42, sw - 2, 1);
    box('#6a50bb', sx, 43, sw, 4);
    box('#543d9c', sx, 47, sw, 2);
  }
  box('#2b1e59', x + 1, 49, end - x - 2, 4);
  box('#3a2a70', x + 1, 49, end - x - 2, 1);
  for (const ax of [x, end - ARM]) {
    box('#543d9c', ax, 34, ARM, 19);
    box('#8a6fdc', ax + 2, 31, ARM - 4, 1);
    box('#6a50bb', ax + 1, 32, ARM - 2, 2);
    box('#6a50bb', ax, 34, ARM, 2);
    box('#463286', ax + 2, 37, ARM - 4, 14);
    box('#3c2b78', ax + ARM - 1, 35, 1, 18);
  }
  for (const fx of [x + 2, end - 5]) {
    box('#b07d3e', fx, 53, 3, 2);
    box('#7d5834', fx, 55, 3, 1);
  }
  // ведёрко попкорна на подлокотнике
  const bx = end - ARM + 1;
  box('#ffe8cb', bx, 23, 6, 3);
  box('#ffd069', bx + 1, 22, 2, 1);
  box('#fff6e2', bx + 4, 22, 1, 2);
  box('#f24d5c', bx, 26, 6, 5);
  box('#fdf8ff', bx + 1, 26, 1, 5);
  box('#fdf8ff', bx + 4, 26, 1, 5);
}

/* ник целиком, в одну или две строки: подбираем самый крупный размер, при котором он помещается */
const SIZES = [11.5, 10.5, 9.5, 8.5, 7.8];
let ruler: CanvasRenderingContext2D | null = null;
function fitName(name: string, width: number): CSSProperties {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  const lines = (size: number, split: boolean) => {
    ruler!.font = `600 ${size}px "Inter Variable", sans-serif`;
    const wide = (t: string) => ruler!.measureText(t).width;
    let count = 1;
    let line = '';
    for (const word of name.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (wide(next) <= width) line = next;
      else {
        if (line) count++;
        line = word;
        if (wide(word) > width) {
          if (!split) return Infinity;
          count += Math.ceil(wide(word) / width) - 1;
        }
      }
    }
    return count;
  };
  // сначала пробуем не рвать слова; длинное слово целиком мельче 8 px уже не прочитать — тогда переносим
  const fontSize = SIZES.find((size) => lines(size, false) <= 2) ?? SIZES.find((size) => lines(size, true) <= 2);
  // два длинных слова: сплошным текстом в три строки, без пустых хвостов
  return fontSize ? { fontSize } : { fontSize: SIZES[SIZES.length - 1], wordBreak: 'break-all' };
}

/** первый смайлик в тексте */
const emoji = (text?: string) => text?.match(/\p{Extended_Pictographic}(\u200d\p{Extended_Pictographic}|\ufe0f|\p{Emoji_Modifier})*/u)?.[0];

function Sitter({ user, me, left, width, last, says, hint, onOpen }: {
  user: User;
  me: boolean;
  left: number;
  width: number;
  last: boolean; // у правого края: облачко разворачивается внутрь
  says: string | null;
  hint: boolean;
  onOpen: () => void;
}) {
  const url = avatarUrl(user.avatar, user.color);
  const pic = isPicture(user.avatar);
  const mood = emoji(user.status);
  const role = user.role === 'leader' ? ' · ведущий' : user.role === 'mod' ? ' · модератор' : '';
  return (
    <button
      type="button"
      className={'seat' + (me ? ' is-me' : '') + (last ? ' is-last' : '')}
      style={{ left, width, '--ava': user.color } as CSSProperties}
      onClick={onOpen}
      aria-label={me ? 'Мой профиль' : `Профиль: ${user.name}`}
      title={`${me ? 'Это ты' : user.name}${role}${user.status ? '\n' + user.status : ''}`}
    >
      <span key={user.avatar ?? ''} className={pic ? 'seat-body is-pic' : 'seat-body'}>
        {url ? <img src={url} alt="" draggable={false} /> : <b className="seat-letter">{[...user.name][0]?.toUpperCase()}</b>}
        {url && !pic && <img className="seat-blink" src={avatarUrl(user.avatar, user.color, true)!} alt="" draggable={false} />}
        {user.role === 'leader' && (
          <svg className="seat-crown" style={{ top: (pic || !url ? 0 : headTop(user.avatar!) * PX) - 10 }} viewBox="0 0 8 4" shapeRendering="crispEdges" aria-hidden="true">
            <path fill="#ffd45e" d="M0 0h1v3H0zM3 0h2v3H3zM7 0h1v3H7zM1 1h1v2H1zM6 1h1v2H6zM2 2h1v1H2zM5 2h1v1H5z" />
            <path fill="#c98a2b" d="M0 3h8v1H0z" />
          </svg>
        )}
      </span>
      {mood && !says && <span className="seat-mood">{mood}</span>}
      {(says || hint) && <span className={says ? 'seat-say' : 'seat-say is-hint'}>{says ?? 'Это ты! Нажми'}</span>}
      <span className="seat-name" style={fitName(user.name, width - 6 - (user.role === 'mod' ? 13 : 0))}>
        {user.role === 'mod' && <Icon name="star" size={10} />}
        <span>{user.name}</span>
      </span>
    </button>
  );
}

interface Props {
  room: RoomState;
  users: User[]; // я — первый
  me?: User;
  last?: ChatMsg; // последнее сообщение: над автором всплывает облачко
  fresh: boolean; // свой профиль ещё ни разу не открывали — подсказываем, где он
  leader: boolean;
  copied: boolean;
  onInvite: () => void;
  onOpen: (u: User) => void;
  onPeople: () => void;
  onSettings: () => void;
}

export function Couch({ room, users, me, last, fresh, leader, copied, onInvite, onOpen, onPeople, onSettings }: Props) {
  const scene = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(364);
  useLayoutEffect(() => {
    const el = scene.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const size = new ResizeObserver(measure);
    size.observe(el);
    return () => size.disconnect();
  }, []);

  // пока не тесно, рядом есть свободное место — позвать ещё кого-нибудь
  // на узком телефоне мест меньше: герои не должны заслонять друг друга
  const fits = Math.min(SEATS, Math.floor((width / PX - ARM * 2 - 4) / (HERO + 1)));
  const seats = Math.min(fits, Math.max(3, users.length + Number(users.length < 5)));
  const shown = users.length > seats ? users.slice(0, seats - 1) : users;
  const { w, lamp, x, seat } = layout(width, seats);
  useLayoutEffect(() => paintRoom(cv.current!, { w, lamp, x, seat }, seats), [w, lamp, x, seat, seats]);
  const place = (i: number) => ({ left: (x + ARM + i * seat) * PX, width: (seat - 1) * PX });

  // облачко над тем, кто только что написал; сообщения, которые были до входа, не в счёт
  const seen = useRef(last?.id);
  const [says, setSays] = useState<{ who?: string; text: string } | null>(null);
  useEffect(() => {
    if (!last || last.id === seen.current) return;
    seen.current = last.id;
    setSays({ who: last.who, text: emoji(last.text) ?? '• • •' });
    const t = setTimeout(() => setSays(null), SAY_MS);
    return () => clearTimeout(t);
    // важен сам факт нового сообщения: после переподключения те же сообщения приходят новыми объектами
  }, [last?.id]);

  const { player, settings } = room;
  return (
    <section className="couch px" aria-label="Участники">
      <header className="couch-head">
        <div>
          <h2 title={settings.title || undefined}>{settings.title || 'Комната'}</h2>
          <button type="button" className="label couch-count" onClick={onPeople} title="Все участники">
            На диване · {users.length}
          </button>
        </div>
        <button type="button" className="btn btn-ghost btn-sm couch-invite" onClick={onInvite} aria-label="Пригласить" title={'Скопировать ссылку /r/' + room.id}>
          <Icon name={copied ? 'check' : 'copy'} size={14} />
          <span className="swap">
            <span hidden={copied}>Пригласить</span>
            <span hidden={!copied}>Скопировано</span>
          </span>
        </button>
        <button type="button" className="btn btn-ghost btn-sm couch-gear" onClick={onSettings} aria-label={leader ? 'Настройки комнаты' : 'Настройки'} title="Настройки">
          <Icon name="gear" />
        </button>
      </header>

      <div className="couch-scene" ref={scene} style={{ height: H * PX }}>
        <div className={player.videoId && player.playing ? 'couch-room is-playing' : 'couch-room'} aria-hidden="true">
          <canvas ref={cv} style={{ width: w * PX, height: H * PX }} />
          {/* отсвет экрана: размытая обложка ролика, видео стоит слева от панели */}
          {player.videoId && <img key={player.videoId} src={thumb(player.videoId)} alt="" />}
        </div>
        {shown.map((u, i) => (
          <Sitter
            key={u.who}
            user={u}
            me={u === me}
            {...place(i)}
            last={i > 2 && i >= seats - 2}
            says={says && says.who === u.who ? says.text : null}
            hint={fresh && u === me}
            onOpen={() => onOpen(u)}
          />
        ))}
        {users.length > seats && (
          <button type="button" className="seat seat-more" style={place(seats - 1)} onClick={onPeople} aria-label="Все участники">
            +{users.length - shown.length}
          </button>
        )}
        {users.length < seats && (
          <button type="button" className="seat seat-free" style={place(users.length)} onClick={onInvite} aria-label="Позвать на свободное место" title="Скопировать приглашение">
            <i aria-hidden="true">+</i>
            <span className="seat-name">{copied ? 'готово!' : 'позвать'}</span>
          </button>
        )}
      </div>
    </section>
  );
}
