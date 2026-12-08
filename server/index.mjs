// synckal — сервер комнат: HTTP раздаёт собранный фронтенд и /api, WebSocket /ws синхронизирует комнаты.
// Всё хранится в памяти процесса: перезапуск сервера = все комнаты пустые.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { limiter } from './limit.mjs';

// в разработке (--dev) сервер всегда на 3000: туда смотрит прокси Vite, а PORT из окружения может принадлежать Vite
const PORT = process.argv.includes('--dev') ? 3000 : Number(process.env.PORT) || 3000;
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const ROOM_TTL = 10 * 60_000; // пустая комната живёт 10 минут
const CHAT_KEEP = 150;
const QUEUE_MAX = 300;
const COLORS = ['#b8a7f0', '#e0b64a', '#6fd8f2', '#3fb950', '#f27aa6', '#f2994a', '#9fe870', '#7aa2f7', '#e879f9', '#f24d5c'];

/** @type {Map<string, Room>} */
const rooms = new Map();
/** @type {Map<string, number>} распущенные комнаты → когда; код какое-то время не занимаем заново */
const disbanded = new Map();
const DISBAND_TTL = 6 * 60 * 60_000;

// защита от флуда: добавление видео — это запрос к YouTube и строка в чате, незнакомое видео в /api/video —
// три запроса наружу. Считаем по адресу: новая вкладка или чистый localStorage счёт не сбрасывают
// shortcut: адрес берём целиком, меняя адреса внутри своего IPv6 /64 лимит обходят; сужать до /64, если начнут
const addLimit = limiter(15, 2000);
const infoLimit = limiter(20, 3000);
// на Render перед нами Cloudflare: настоящий адрес в заголовке. Без него заголовок подделывается — не верим
const clientIp = (req) => (process.env.RENDER_EXTERNAL_URL && req.headers['cf-connecting-ip']) || req.socket.remoteAddress;

const now = () => Date.now();
const uid = (n = 8) => crypto.randomBytes(n).toString('base64url').slice(0, n);
// не-строки от клиента (объект с кривым toString роняет String()) просто отбрасываем
const clip = (s, n) => (typeof s === 'string' ? s : '').trim().slice(0, n);
const roomCode = () => {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += abc[crypto.randomInt(abc.length)];
  return rooms.has(s) || disbanded.has(s) ? roomCode() : s;
};
const validRoom = (s) => typeof s === 'string' && /^[a-z0-9-]{3,32}$/.test(s);

/** Достаёт id видео из любой формы ссылки YouTube или голого id. */
export function parseVideoId(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  if (host === 'youtu.be') return u.pathname.slice(1, 12).match(/^[\w-]{11}$/)?.[0] ?? null;
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  const v = u.searchParams.get('v');
  if (v && /^[\w-]{11}$/.test(v)) return v;
  const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
  return m ? m[1] : null;
}

/** «1:23», «1m23s», «83» → секунды; параметр t= из ссылки */
function parseStart(input) {
  try {
    const u = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    const t = u.searchParams.get('t') ?? u.searchParams.get('start');
    if (!t) return 0;
    const m = /^\d+$/.test(t) ? [t, 0, 0, t] : t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    const sec = m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
    return Number.isFinite(sec) ? Math.min(sec, 24 * 3600) : 0; // «t=99999…» — не Infinity и не через сутки
  } catch {
    return 0;
  }
}

const metaCache = new Map();
/** Название и автор через oEmbed YouTube (без ключа API). Недоступное/приватное видео → null. */
async function videoMeta(id) {
  if (metaCache.has(id)) return metaCache.get(id);
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return r.status === 401 || r.status === 403 || r.status === 404 ? null : { title: id, author: '' };
    const j = await r.json();
    const meta = { title: clip(j.title, 200) || id, author: clip(j.author_name, 100) };
    metaCache.set(id, meta);
    if (metaCache.size > 5000) metaCache.delete(metaCache.keys().next().value);
    return meta;
  } catch {
    return { title: id, author: '' }; // сеть недоступна — всё равно добавляем
  }
}

const infoCache = new Map(); // id → { at, data }
const INFO_TTL = 30 * 60_000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

/**
 * Раскадровка из страницы видео. spec: «шаблон|уровень|уровень…», уровень — «w#h#кадров#столбцов#строк#интервал_мс#имя#sigh».
 * Берём самый крупный уровень (обычно 320×180, листы 3×3, кадр каждые 2 с).
 */
export function parseStoryboard(spec) {
  if (!spec) return null;
  const [base, ...levels] = spec.split('|');
  for (let L = levels.length - 1; L >= 0; L--) {
    const [w, h, count, cols, rows, interval, name, sigh] = levels[L].split('#');
    if (!name || !sigh || !+w || !+count) continue;
    return {
      url: base.replace('$L', String(L)).replace('$N', name) + '&sigh=' + sigh, // $M в url — номер листа
      w: +w,
      h: +h,
      count: +count,
      cols: +cols,
      rows: +rows,
      interval: +interval,
    };
  }
  return null;
}

async function watchPage(id) {
  const get = (host) =>
    fetch(`https://${host}/watch?v=${id}&hl=ru`, {
      headers: { 'user-agent': UA, 'accept-language': 'ru,en;q=0.8', cookie: 'CONSENT=YES+1; SOCS=CAI' },
      signal: AbortSignal.timeout(8000),
    });
  // адресу Render YouTube отвечает 429 на www; мобильная страница отдаёт ту же раскадровку и главы
  let r = await get('www.youtube.com');
  if (r.status === 429) r = await get('m.youtube.com');
  if (!r.ok) throw new Error('watch ' + r.status + ' ' + r.url);
  const html = await r.text();
  const spec = html.match(/"playerStoryboardSpecRenderer":\{"spec":"([^"]+)"/)?.[1]?.replace(/\\u0026/g, '&');
  const chapters = [];
  const seen = new Set();
  for (const m of html.matchAll(/"chapterRenderer":\{"title":\{"simpleText":"((?:[^"\\]|\\.)*)"\},"timeRangeStartMillis":(\d+)/g)) {
    const t = Number(m[2]) / 1000;
    if (seen.has(t)) continue; // главы на странице повторяются в нескольких блоках
    seen.add(t);
    let title = m[1];
    try {
      title = JSON.parse('"' + m[1] + '"');
    } catch {}
    chapters.push({ t, title: clip(title, 100) });
  }
  chapters.sort((a, b) => a.t - b.t);
  // TEMP диагностика: почему на Render нет раскадровки
  const why = spec ? undefined : `${r.status} ${r.url} len=${html.length} ` + (html.match(/"playabilityStatus":\{"status":"[A-Z_]+"(,"reason":"[^"]{0,120})?/)?.[0] ?? 'no-playability');
  return { storyboard: parseStoryboard(spec), chapters, why };
}

async function votes(id) {
  // публичных дизлайков у YouTube нет — оценка от Return YouTube Dislike (лайки там настоящие)
  const r = await fetch('https://returnyoutubedislikeapi.com/votes?videoId=' + id, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('votes ' + r.status);
  const j = await r.json();
  return { likes: num(j.likes, null), dislikes: num(j.dislikes, null), views: num(j.viewCount, null) };
}

const SB_CATS = encodeURIComponent(JSON.stringify(['sponsor', 'selfpromo', 'interaction']));
/** рекламные вставки из SponsorBlock: [[начало, конец], …] в секундах, пересекающиеся слиты */
async function sponsorSegments(id) {
  const r = await fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${id}&categories=${SB_CATS}`, { signal: AbortSignal.timeout(6000) });
  if (r.status === 404) return []; // так SponsorBlock отвечает, когда отрезков нет
  if (!r.ok) throw new Error('sponsorblock ' + r.status);
  const segs = (await r.json())
    .filter((s) => s.actionType === 'skip' && Array.isArray(s.segment))
    .map((s) => [num(s.segment[0], 0), num(s.segment[1], 0)])
    .filter(([a, b]) => b - a >= 1)
    .sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of segs) {
    const last = out.at(-1);
    if (last && a <= last[1] + 0.5) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

async function loadInfo(id) {
  const [page, v, sb] = await Promise.allSettled([watchPage(id), votes(id), sponsorSegments(id)]);
  return {
    storyboard: page.status === 'fulfilled' ? page.value.storyboard : null,
    chapters: page.status === 'fulfilled' ? page.value.chapters : [],
    why: page.status === 'fulfilled' ? page.value.why : String(page.reason?.message ?? page.reason), // TEMP
    sponsor: sb.status === 'fulfilled' ? sb.value : [],
    ...(v.status === 'fulfilled' ? v.value : { likes: null, dislikes: null, views: null }),
  };
}

const cachedInfo = (id) => {
  const c = infoCache.get(id);
  return c && now() - c.at < INFO_TTL ? c.data : null;
};

/** в кэше лежит сам запрос, а не ответ: новое видео вся комната просит разом, а наружу уходит один запрос */
function videoInfo(id) {
  let data = cachedInfo(id);
  if (data) return data;
  data = loadInfo(id);
  infoCache.set(id, { at: now(), data });
  if (infoCache.size > 2000) infoCache.delete(infoCache.keys().next().value);
  return data;
}

// клиент не читает, а мы шлём: очередь отправки росла бы без предела в общей памяти. Отключаем — он переподключится
const BUFFER_MAX = 4 * 1024 * 1024;
function sendRaw(ws, data) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > BUFFER_MAX) return ws.terminate();
  ws.send(data);
}

class Room {
  constructor(id) {
    this.id = id;
    this.created = now();
    /** @type {Map<string, Member>} uid → участник (по одному на вкладку) */
    this.members = new Map();
    this.creatorCid = null; // кто создал комнату — только он может её распустить
    this.leaderCid = null; // ведущий — по постоянному id клиента, переживает перезагрузку страницы
    this.mods = new Set(); // cid модераторов
    this.banned = new Set(); // cid выгнанных: обратно не пускаем
    this.joinOrder = new Map(); // cid → когда впервые зашёл (для передачи короны)
    // listed — видна в списке на главной; рекламные вставки (SponsorBlock) пропускаются всегда
    this.settings = { open: true, listed: true, title: '' };
    this.sponsor = null; // { id, segs } — вставки текущего видео, segs = null, пока грузятся
    this.sbTimer = 0;
    this.player = { videoId: null, title: '', author: '', playing: false, pos: 0, at: now(), rate: 1, rev: 0, item: null };
    this.queue = [];
    this.chat = [];
    this.leaving = new Map(); // cid → таймер строки «выходит»
    this.emptySince = now();
    this.colorIdx = 0;
    this.adds = Promise.resolve(); // добавления применяются в порядке получения, а не ответов oEmbed
  }

  /** ведущий среди подключённых: настоящий, если он тут, иначе самый давний участник */
  leader() {
    const cids = new Set([...this.members.values()].map((m) => m.cid));
    if (this.leaderCid && cids.has(this.leaderCid)) return this.leaderCid;
    let best = null, bestT = Infinity;
    for (const c of cids) {
      const t = this.joinOrder.get(c) ?? Infinity;
      if (t < bestT) (best = c), (bestT = t);
    }
    return best;
  }
  role(cid) {
    if (cid === this.leader()) return 'leader';
    if (this.mods.has(cid)) return 'mod';
    return 'user';
  }
  canControl(cid) {
    return this.settings.open || this.role(cid) !== 'user';
  }
  isStaff(cid) {
    return this.role(cid) !== 'user';
  }

  position() {
    const p = this.player;
    return p.playing ? p.pos + ((now() - p.at) / 1000) * p.rate : p.pos;
  }
  setPlayer(patch) {
    // позицию досчитываем до изменения: смена скорости или паузы не должна сдвигать время
    const pos = patch.pos ?? this.position();
    Object.assign(this.player, patch, { pos: Math.max(0, pos), at: now(), rev: this.player.rev + 1 });
  }
  playItem(item, startAt = 0) {
    if (!item) {
      this.setPlayer({ videoId: null, title: '', author: '', item: null, playing: false, pos: 0 });
      return;
    }
    this.setPlayer({ videoId: item.videoId, title: item.title, author: item.author, item: item.id, playing: true, pos: startAt || item.start || 0 });
  }
  next() {
    this.playItem(this.queue.shift() ?? null);
  }

  snapshot() {
    const leader = this.leader();
    // несколько вкладок одного человека — одна строка; ids — все его подключения (cid наружу не отдаём)
    const byCid = new Map();
    for (const m of this.members.values()) {
      const u = byCid.get(m.cid);
      if (u) u.ids.push(m.id);
      else
        byCid.set(m.cid, {
          id: m.id,
          ids: [m.id],
          name: m.name,
          color: m.color,
          role: m.cid === leader ? 'leader' : this.mods.has(m.cid) ? 'mod' : 'user',
          ...(m.cid === this.creatorCid ? { creator: true } : {}),
        });
    }
    const users = [...byCid.values()];
    return {
      id: this.id,
      settings: this.settings,
      player: this.player,
      queue: this.queue,
      users,
    };
  }

  send(ws, msg) {
    sendRaw(ws, JSON.stringify(msg));
  }
  broadcast(msg) {
    const data = JSON.stringify(msg);
    for (const m of this.members.values()) sendRaw(m.ws, data);
  }
  sync() {
    this.broadcast({ t: 'room', room: this.snapshot(), now: now() });
    this.armSponsor();
  }
  /**
   * Пропуск рекламы у всех сразу: сервер знает позицию по своим часам, поэтому сам ставит таймер
   * на начало ближайшей вставки и перематывает комнату. Если в вставку перемотали вручную
   * (и уже смотрят дольше секунды) — её не трогаем, ждём следующую.
   */
  armSponsor() {
    clearTimeout(this.sbTimer);
    const p = this.player;
    if (!p.videoId || !p.playing) return;
    if (this.sponsor?.id !== p.videoId) {
      const id = p.videoId;
      this.sponsor = { id, segs: null };
      videoInfo(id).then((info) => {
        if (this.sponsor?.id !== id) return;
        this.sponsor.segs = info.sponsor;
        this.armSponsor();
      });
      return;
    }
    const segs = this.sponsor.segs;
    if (!segs) return;
    const pos = this.position();
    const seg = segs.find(([a, b]) => a > pos - 1 && b > pos + 0.5);
    if (!seg) return;
    const rev = p.rev;
    this.sbTimer = setTimeout(() => {
      if (!rooms.has(this.id) || this.player.rev !== rev) return;
      this.setPlayer({ pos: seg[1] });
      this.say(`Пропущена реклама ${mmss(seg[0])}–${mmss(seg[1])} (SponsorBlock)`);
      this.sync();
    }, Math.max(0, ((seg[0] - pos) / p.rate) * 1000));
  }
  /** play — что включили: клиент рисует карточку с обложкой; add — что добавили в очередь: клиент склеивает
      подряд идущие добавления одного человека в одну строку. Старые клиенты покажут text */
  say(text, from, play, add) {
    const msg = { id: uid(10), ts: now(), text, ...(from ? { uid: from.id, name: from.name, color: from.color } : { sys: true }), ...(play && { play }), ...(add && { add }) };
    this.chat.push(msg);
    if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
    this.broadcast({ t: 'chat', msg });
  }
}

/** @typedef {{ id: string, cid: string, name: string, color: string, ws: import('ws').WebSocket, room: Room, ip: string }} Member */

function getRoom(id) {
  let r = rooms.get(id);
  if (!r) rooms.set(id, (r = new Room(id)));
  return r;
}

const isVid = (s) => typeof s === 'string' && /^[\w-]{11}$/.test(s);
/**
 * Комнаты живут в памяти, и каждый деплой их стирал. Теперь первый, кто переподключился к уже несуществующей
 * комнате, присылает, что у него было: плеер, очередь, настройки. Это ввод клиента — проверяем всё поле за полем.
 */
function restore(room, r) {
  if (!r || typeof r !== 'object') return;
  const s = r.settings ?? {};
  if (typeof s.open === 'boolean') room.settings.open = s.open;
  if (typeof s.listed === 'boolean') room.settings.listed = s.listed;
  room.settings.title = clip(s.title, 48);
  room.queue = (Array.isArray(r.queue) ? r.queue : [])
    .filter((it) => it && isVid(it.videoId))
    .slice(0, QUEUE_MAX)
    .map((it) => ({ id: uid(10), videoId: it.videoId, title: clip(it.title, 200) || it.videoId, author: clip(it.author, 100), by: clip(it.by, 24), ...(COLORS.includes(it.color) && { color: it.color }), start: Math.min(num(it.start, 0), 24 * 3600) }));
  const p = r.player ?? {};
  if (isVid(p.videoId)) {
    room.player.rev = Math.min(num(p.rev, 0) | 0, 1e9); // rev продолжаем: иначе у клиентов совпал бы старый «ended»
    room.setPlayer({
      videoId: p.videoId,
      title: clip(p.title, 200) || p.videoId,
      author: clip(p.author, 100),
      item: clip(p.item, 20) || null,
      playing: p.playing === true,
      pos: Math.min(num(p.pos, 0), 24 * 3600),
      rate: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].includes(p.rate) ? p.rate : 1,
    });
  }
  room.restored = now();
  room.say('Сервер обновился — комната восстановлена');
}

// ───────── обработка сообщений ─────────

const handlers = {
  async add(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    const videoId = parseVideoId(d.url);
    if (!videoId) return room.send(m.ws, { t: 'error', text: 'Не похоже на ссылку YouTube' });
    if (room.queue.length >= QUEUE_MAX) return room.send(m.ws, { t: 'error', text: 'Очередь переполнена' });
    if (!addLimit(m.ip)) return room.send(m.ws, { t: 'error', text: 'Слишком много видео подряд — подожди пару секунд' });
    // запросы к oEmbed идут параллельно, а результат ждёт своей очереди за предыдущими добавлениями
    const metaP = videoMeta(videoId);
    const turn = room.adds.then(() => metaP);
    room.adds = turn.then(() => {}, () => {});
    const meta = await turn;
    if (!meta) return room.send(m.ws, { t: 'error', text: 'Видео недоступно или приватное' });
    // пока ждали oEmbed, комнату могли распустить, участника выгнать, права забрать, плейлист заполнить
    if (rooms.get(room.id) !== room || !room.members.has(m.id) || !room.canControl(m.cid)) return;
    if (room.queue.length >= QUEUE_MAX) return room.send(m.ws, { t: 'error', text: 'Очередь переполнена' });
    const item = { id: uid(10), videoId, title: meta.title, author: meta.author, by: m.name, color: m.color, start: parseStart(d.url) };
    if (d.mode === 'now' || !room.player.videoId) {
      room.playItem(item);
      room.say(`${m.name} включает «${item.title}»`, null, { vid: item.videoId, title: item.title, by: m.name });
    } else {
      if (d.mode === 'next') room.queue.unshift(item);
      else room.queue.push(item);
      room.say(`${m.name} добавляет «${item.title}»${d.mode === 'next' ? ' следующим' : ''}`, null, null, d.mode === 'next' ? null : { uid: m.id, by: m.name, title: item.title });
    }
    room.sync();
  },
  remove(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    room.queue = room.queue.filter((it) => it.id !== d.id);
    room.sync();
  },
  move(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    const i = room.queue.findIndex((it) => it.id === d.id);
    if (i < 0) return;
    const to = Math.max(0, Math.min(room.queue.length - 1, Number(d.to) | 0));
    const [it] = room.queue.splice(i, 1);
    room.queue.splice(to, 0, it);
    room.sync();
  },
  shuffle(room, m) {
    if (!room.canControl(m.cid)) return deny(m);
    const q = room.queue;
    for (let i = q.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [q[i], q[j]] = [q[j], q[i]];
    }
    room.sync();
  },
  clear(room, m) {
    if (!room.canControl(m.cid)) return deny(m);
    room.queue = [];
    room.say(`${m.name} очищает очередь`);
    room.sync();
  },
  playItem(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    const i = room.queue.findIndex((it) => it.id === d.id);
    if (i < 0) return;
    const [it] = room.queue.splice(i, 1);
    room.playItem(it);
    room.say(`${m.name} включает «${it.title}»`, null, { vid: it.videoId, title: it.title, by: m.name });
    room.sync();
  },
  skip(room, m) {
    if (!room.canControl(m.cid)) return deny(m);
    if (!room.player.videoId) return;
    room.say(`${m.name} пропускает видео`);
    room.next();
    room.sync();
  },
  ended(room, m, d) {
    // первый, у кого видео закончилось, переключает; остальные «ended» по тому же rev игнорируются.
    // В закрытой комнате слушаем только ведущего и модераторов, иначе это пропуск без прав
    if (!room.canControl(m.cid)) return;
    if (d.rev !== room.player.rev || !room.player.videoId) return;
    room.next();
    room.sync();
  },
  play(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    if (!room.player.videoId) return;
    room.setPlayer({ playing: true, pos: num(d.pos, room.position()) + lag(d) * room.player.rate });
    room.sync();
  },
  pause(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    room.setPlayer({ playing: false, pos: num(d.pos, room.position()) });
    room.sync();
  },
  seek(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    room.setPlayer({ pos: num(d.pos, 0) + (room.player.playing ? lag(d) * room.player.rate : 0) });
    room.sync();
  },
  rate(room, m, d) {
    if (!room.canControl(m.cid)) return deny(m);
    const rate = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].includes(d.rate) ? d.rate : 1;
    room.setPlayer({ rate });
    room.sync();
  },
  chat(room, m, d) {
    const text = clip(d.text, 500);
    if (!text) return;
    if (now() - (m.lastChat ?? 0) < 350) return; // антифлуд
    m.lastChat = now();
    room.say(text, m);
  },
  // погладили котика под видео: мурлычет у всех, рядом — кто гладит. Клиент шлёт не чаще раза в секунду
  pet(room, m) {
    if (now() - (m.lastPet ?? 0) < 800) return;
    m.lastPet = now();
    room.broadcast({ t: 'pet', name: m.name, color: m.color });
  },
  name(room, m, d) {
    const name = clip(d.name, 24);
    if (!name || name === m.name) return;
    if (now() - (m.lastChat ?? 0) < 350) return; // тот же антифлуд, что у чата: смена ника пишет в чат
    m.lastChat = now();
    room.say(`${m.name} теперь ${name}`);
    for (const x of room.members.values()) if (x.cid === m.cid) x.name = name;
    room.sync();
  },
  settings(room, m, d) {
    if (room.role(m.cid) !== 'leader') return deny(m);
    if (typeof d.open === 'boolean') room.settings.open = d.open;
    if (typeof d.listed === 'boolean') room.settings.listed = d.listed;
    if (typeof d.title === 'string') room.settings.title = clip(d.title, 48);
    room.sync();
  },
  promote(room, m, d) {
    // ведущий: mod — назначить/снять модератора, leader — передать корону
    if (room.role(m.cid) !== 'leader') return deny(m);
    const target = room.members.get(d.uid);
    if (!target || target.cid === m.cid) return;
    if (d.role === 'leader') {
      room.leaderCid = target.cid;
      room.mods.add(m.cid);
      room.mods.delete(target.cid);
      room.say(`${m.name} передаёт корону: ${target.name}`);
    } else if (d.role === 'mod') {
      room.mods.add(target.cid);
      room.say(`${target.name} теперь модератор`);
    } else {
      room.mods.delete(target.cid);
      room.say(`${target.name} больше не модератор`);
    }
    room.sync();
  },
  disband(room, m) {
    if (m.cid !== room.creatorCid) return room.send(m.ws, { t: 'error', text: 'Распустить комнату может только её создатель' });
    rooms.delete(room.id);
    disbanded.set(room.id, now());
    for (const x of room.members.values()) {
      room.send(x.ws, { t: 'disbanded' });
      x.ws.close(4002, 'disbanded');
    }
    room.members.clear();
  },
  kick(room, m, d) {
    if (!room.isStaff(m.cid)) return deny(m);
    const target = room.members.get(d.uid);
    if (!target || target.cid === m.cid) return;
    // модератор может выгнать только обычного участника, ведущий — любого
    if (room.role(target.cid) === 'leader' || (room.role(m.cid) !== 'leader' && room.role(target.cid) !== 'user')) return deny(m);
    room.banned.add(target.cid);
    room.mods.delete(target.cid);
    for (const x of room.members.values()) {
      if (x.cid !== target.cid) continue;
      room.send(x.ws, { t: 'kicked' });
      x.ws.close(4001, 'kicked');
    }
    room.say(`${m.name} выгоняет ${target.name}`);
  },
};

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const num = (v, def) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : def);
// Сколько секунд назад нажали (at — время нажатия по серверным часам, клиент знает их по пингам).
// У нажавшего видео всё это время уже играло дальше: без поправки комната отстала бы от него на задержку
// сети, и после ответа сервера его плеер отскакивал бы назад. Не больше 5 с — на случай кривых часов
const lag = (d) => (typeof d.at === 'number' && Number.isFinite(d.at) ? Math.min(5, Math.max(0, (now() - d.at) / 1000)) : 0);
const deny = (m) => m.room.send(m.ws, { t: 'error', text: 'Это может только ведущий или модератор' });

// ───────── HTTP ─────────

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

// плеер — iframe API YouTube, обложки и раскадровки — i.ytimg.com; frame-ancestors запрещает встраивать сайт в чужой iframe
const CSP =
  "default-src 'self'; script-src 'self' https://www.youtube.com; frame-src https://www.youtube.com; img-src 'self' data: https://i.ytimg.com; " +
  "style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, one, few, many) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};

/** Превью ссылки /r/<код> в мессенджерах: название комнаты, что играет, сколько внутри, обложка видео. */
function roomPreview(html, id) {
  const r = rooms.get(id);
  const title = (r?.settings.title || `Комната ${id}`) + ' · divan.watch';
  let desc = 'Заходи — смотрим YouTube вместе. Пауза и перемотка у всех сразу.';
  if (r?.player.videoId) {
    const n = new Set([...r.members.values()].map((m) => m.cid)).size;
    desc = `Сейчас: «${r.player.title}»` + (n ? ` · ${n} ${plural(n, 'человек смотрит', 'человека смотрят', 'человек смотрят')}` : '') + '. Заходи!';
  }
  const tags = `<meta name="robots" content="noindex" />`;
  return html
    .replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + `https://divan.watch/r/${id}`)
    // играет видео — вместо общей картинки сайта его обложка
    .replace(/(<meta property="og:image" content=")[^"]*/, (_, a) => a + (r?.player.videoId ? `https://i.ytimg.com/vi/${r.player.videoId}/hqdefault.jpg` : 'https://divan.watch/og.png'))
    // замена функцией: «$10» в названии иначе читается как шаблон replace
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + esc(title))
    .replace(/(<meta property="og:description" content=")[^"]*/, (_, a) => a + esc(desc))
    .replace('</head>', tags + '</head>');
}

const server = http.createServer((req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('strict-transport-security', 'max-age=31536000');
  res.setHeader('content-security-policy', CSP);
  // синхронная ошибка (кривой URL вроде «//», \0 в пути для fs.stat) иначе роняет весь процесс
  try {
    handle(req, res);
  } catch {
    if (!res.headersSent) json(res, 400, { error: 'bad request' });
  }
});

function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/new' && req.method === 'POST') return json(res, 200, { room: roomCode() });
  if (url.pathname === '/api/rooms') {
    // список комнат для главной (и проверка здоровья на Render): кто внутри, что играет
    const list = [...rooms.values()]
      .filter((r) => r.settings.listed && r.members.size > 0)
      .map((r) => {
        const users = r.snapshot().users.map((u) => ({ name: u.name, color: u.color, role: u.role }));
        return {
          id: r.id,
          title: r.settings.title,
          users,
          videoId: r.player.videoId,
          video: r.player.title,
          author: r.player.author,
          playing: r.player.playing,
          queue: r.queue.length,
        };
      })
      .sort((a, b) => b.users.length - a.users.length || Number(!!b.videoId) - Number(!!a.videoId))
      .slice(0, 48);
    return json(res, 200, { rooms: list, online: list.reduce((n, r) => n + r.users.length, 0) });
  }
  const vi = url.pathname.match(/^\/api\/video\/([\w-]{11})$/);
  if (vi) {
    // в счёт идут только незнакомые видео: готовое из кэша наружу не ходит
    if (!cachedInfo(vi[1]) && !infoLimit(clientIp(req))) return json(res, 429, { error: 'too many requests' });
    videoInfo(vi[1]).then(
      (data) => json(res, 200, data),
      () => json(res, 502, { error: 'youtube unavailable' }),
    );
    return;
  }
  if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'not found' });

  // статика из dist/, всё остальное — index.html (маршруты SPA)
  let file;
  try {
    file = path.join(DIST, decodeURIComponent(url.pathname));
  } catch {
    return json(res, 400, { error: 'bad path' });
  }
  if (!(file + path.sep).startsWith(DIST + path.sep)) return json(res, 400, { error: 'bad path' });
  fs.stat(file, (err, st) => {
    // незнакомый адрес — та же страница (приложение покажет «не найдено»), но с кодом 404 для поисковиков
    let status = 200;
    if (err || !st.isFile()) {
      file = path.join(DIST, 'index.html');
      if (url.pathname !== '/' && !/^\/r\/[a-z0-9-]{3,32}\/?$/.test(url.pathname)) status = 404;
    }
    fs.readFile(file, (err2, data) => {
      if (err2) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        return res.end('Фронтенд не собран: npm run build (или npm run dev для разработки)');
      }
      const ext = path.extname(file);
      const rm = ext === '.html' && url.pathname.match(/^\/r\/([a-z0-9-]{3,32})\/?$/);
      if (rm) data = roomPreview(data.toString(), rm[1]);
      res.writeHead(status, {
        'content-type': MIME[ext] ?? 'application/octet-stream',
        // комнаты — личные: в поиск не пускаем, а превью в мессенджерах это не мешает
        ...(rm && { 'x-robots-tag': 'noindex' }),
        'cache-control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      res.end(data);
    });
  });
}

// ───────── WebSocket ─────────

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

wss.on('connection', (ws, req) => {
  /** @type {Member | null} */
  let me = null;
  const ip = clientIp(req);
  ws.isAlive = true;
  ws.on('error', () => {}); // битый или слишком большой кадр: ws закроет только это соединение, без обработчика падает весь процесс
  ws.on('pong', () => (ws.isAlive = true));

  // отклонённый промис слушателя без catch завершает процесс — со всеми комнатами
  ws.on('message', (raw) => onMessage(raw).catch((e) => console.error('ws message', e)));

  async function onMessage(raw) {
    let d;
    try {
      d = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!d || typeof d.t !== 'string') return;
    if (d.t === 'ping') return ws.send(JSON.stringify({ t: 'pong', c: d.c, s: now() }));

    if (d.t === 'join') {
      if (me || !validRoom(d.room)) return;
      if (disbanded.has(d.room)) {
        ws.send(JSON.stringify({ t: 'disbanded' }));
        return ws.close(4002, 'disbanded');
      }
      const isNew = !rooms.has(d.room);
      const room = getRoom(d.room);
      if (isNew && d.restore) restore(room, d.restore);
      const cid = clip(d.cid, 40) || uid(12);
      if (room.banned.has(cid)) {
        room.send(ws, { t: 'kicked' });
        return ws.close(4001, 'kicked');
      }
      const fresh = !room.joinOrder.has(cid);
      if (fresh) room.joinOrder.set(cid, now());
      if (room.restored) {
        // shortcut: первую минуту после перезапуска роль берём со слов клиента — присвоить корону может только тот,
        // у кого есть ссылка и кто успел зайти; если начнут злоупотреблять — подписывать роли на сервере
        const was = d.restore?.was;
        if (now() - room.restored < 60_000 && was) {
          if (was.creator === true) room.creatorCid = cid;
          if (was.role === 'leader') room.leaderCid = cid;
          if (was.role === 'mod') room.mods.add(cid);
        }
      } else if (!room.leaderCid) room.leaderCid = room.creatorCid = cid; // создатель комнаты — ведущий
      const sameCid = [...room.members.values()].find((x) => x.cid === cid);
      me = { id: uid(10), cid, name: clip(d.name, 24) || 'Гость', color: sameCid?.color ?? COLORS[room.colorIdx++ % COLORS.length], ws, room, ip };
      room.members.set(me.id, me);
      room.emptySince = 0;
      room.send(ws, { t: 'welcome', you: me.id, room: room.snapshot(), chat: room.chat, now: now() });
      const back = room.leaving.get(cid);
      if (back) {
        clearTimeout(back); // перезагрузил страницу — ни «выходит», ни «заходит»
        room.leaving.delete(cid);
      } else if (!sameCid) room.say(`${me.name} заходит в комнату`);
      room.sync();
      return;
    }
    if (!me) return;
    // повтор действия плеера, на которое клиент не дождался ответа: применяем, только если комната с тех пор
    // не менялась. Иначе первое сообщение уже дошло (потерялся ответ) или его перебило чужое действие
    if (d.base !== undefined && d.base !== me.room.player.rev) return;
    // действие плеера относится к ролику, который тогда играл: запоздавшая перемотка не двигает следующий
    if (d.item !== undefined && d.item !== me.room.player.item) return;
    const h = Object.hasOwn(handlers, d.t) ? handlers[d.t] : null;
    if (h) {
      try {
        await h(me.room, me, d);
      } catch (e) {
        console.error('handler', d.t, e);
      }
    }
  }

  ws.on('close', () => {
    if (!me) return;
    const room = me.room;
    if (!room.members.delete(me.id)) return; // комнату распустили — участников уже нет
    const stillHere = [...room.members.values()].some((x) => x.cid === me.cid);
    // «выходит» — только если за 5 с не вернулся: перезагрузка и обрыв сети не засоряют чат
    if (!stillHere && !room.leaving.has(me.cid) && !room.banned.has(me.cid)) { // выгнанного уже проводили «выгоняет»
      const { cid, name } = me;
      room.leaving.set(cid, setTimeout(() => room.leaving.delete(cid) && rooms.get(room.id) === room && room.say(`${name} выходит`), 5000));
    }
    if (room.members.size === 0) {
      room.emptySince = now();
      // никого нет — ставим на паузу, чтобы вернувшиеся продолжили с того же места
      if (room.player.playing) room.setPlayer({ playing: false });
    }
    room.sync();
  });
});

// пинг соединений и уборка пустых комнат
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
  addLimit.sweep();
  infoLimit.sweep();
  for (const [id, t] of disbanded) if (now() - t > DISBAND_TTL) disbanded.delete(id);
  for (const [id, r] of rooms) if (r.members.size === 0 && r.emptySince && now() - r.emptySince > ROOM_TTL) rooms.delete(id);
}, 30_000);

// бесплатный Render усыпляет сервис через 15 минут без входящих запросов, и первый заход потом грузится ~50 с.
// Стучимся сами к себе через внешний адрес (он идёт через балансировщик Render и считается заходом)
if (process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => fetch(process.env.RENDER_EXTERNAL_URL + '/api/rooms', { signal: AbortSignal.timeout(10_000) }).catch(() => {}), 10 * 60_000);
}

server.listen(PORT,() => console.log(`divan.watch: http://localhost:${PORT}`));
