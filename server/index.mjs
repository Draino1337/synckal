// synckal — сервер комнат: HTTP раздаёт собранный фронтенд и /api, WebSocket /ws синхронизирует комнаты.
import { recovery } from './recovery.mjs';
import { openStore, writer } from './storage.mjs';
import { catalog } from './catalog.mjs';
import { outbox } from './outbox.mjs';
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
const RENAME_MS = 3000;
// Список котов общий с клиентом (src/lib/profile.ts).
const { colors: COLORS, avatars: AVATARS } = JSON.parse(fs.readFileSync(new URL('./profile.json', import.meta.url), 'utf8'));

const now = () => Date.now();
const uid = (n = 8) => crypto.randomBytes(n).toString('base64url').slice(0, n);
// не-строки от клиента (объект с кривым toString роняет String()) просто отбрасываем. NUL и половинку эмодзи
// не принимает PostgreSQL: ошибка записи роняет /api/health, и Render перезапускает сервер. Знаки направления письма
// переворачивают чужие строки в чате, невидимые знаки дают пустой ник или двойника чужого
const clip = (s, n) =>
  (typeof s === 'string' ? s : '').replace(/[\0-\x1f\x7f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/g, ' ').trim().slice(0, n).toWellFormed();
const num = (v, def) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : def);
/** Внешность из сообщения клиента: только известные персонажи и текстовый статус, остальное отбрасываем. */
function look(d) {
  const out = {};
  if (typeof d.avatar === 'string' && Object.hasOwn(AVATARS, d.avatar)) out.avatar = d.avatar;
  if (typeof d.status === 'string') out.status = clip(d.status, 40);
  return out;
}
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
    throw new Error('Не удалось получить данные видео');
  }
}

const infoCache = new Map(); // id → { expires, data }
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

// isLiveContent также бывает у записей. Проверяем статус именно текущего эфира.
export function liveStatus(html) {
  const json = html.match(/ytInitialPlayerResponse\s*=\s*(\{.*?\})\s*(?:;|<\/script>)/s)?.[1];
  if (!json) return null;
  try {
    const player = JSON.parse(json);
    const broadcast = player.microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
    if (broadcast?.endTimestamp) return false;
    if (broadcast?.isLiveNow || player.videoDetails?.isLive) return true;
    if (player.videoDetails?.isLiveContent === false) return false;
  } catch {}
  return null;
}

async function watchPage(id) {
  const r = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=ru', {
    headers: { 'user-agent': UA, 'accept-language': 'ru,en;q=0.8', cookie: 'CONSENT=YES+1; SOCS=CAI' },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('watch ' + r.status);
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
  return { storyboard: parseStoryboard(spec), chapters, live: liveStatus(html) };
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
    live: page.status === 'fulfilled' ? page.value.live : null,
    storyboard: page.status === 'fulfilled' ? page.value.storyboard : null,
    chapters: page.status === 'fulfilled' ? page.value.chapters : [],
    sponsor: sb.status === 'fulfilled' ? sb.value : [],
    ...(v.status === 'fulfilled' ? v.value : { likes: null, dislikes: null, views: null }),
  };
}

const cachedInfo = (id) => {
  const c = infoCache.get(id);
  return c && now() < c.expires ? c.data : null;
};

/** в кэше лежит сам запрос, а не ответ: новое видео вся комната просит разом, а наружу уходит один запрос */
function videoInfo(id) {
  let data = cachedInfo(id);
  if (data) return data;
  data = loadInfo(id).then((result) => {
    // Статус эфира может смениться, например пока он стоит в очереди.
    const entry = infoCache.get(id);
    if (result.live !== false && entry?.data === data) entry.expires = now() + 30_000;
    return result;
  });
  infoCache.set(id, { expires: now() + INFO_TTL, data });
  if (infoCache.size > 2000) infoCache.delete(infoCache.keys().next().value);
  return data;
}

export async function createServer({
  store,
  metadata = videoMeta,
  info = videoInfo,
  clock = Date.now,
  ttl = ROOM_TTL,
  dist = DIST,
  lookup = catalog(),
  createLimit = limiter(10, 6000),
  // подключения и все сообщения с одного адреса: каждая команда рассылается всей комнате. Запас — на 300 видео разом
  // shortcut: считаем частоту, а не число открытых соединений; ограничить и его, если начнут копить
  joinLimit = limiter(40, 1500),
  messageLimit = limiter(400, 40),
  joinWait = 15_000,
  recoveryKey = process.env.DATABASE_URL ? null : process.env.ROOM_RECOVERY_KEY,
} = {}) {
  store ??= await openStore();
  const backup = recovery(recoveryKey);
  const stats = { reconnects: 0, maxBuffer: 0, dropped: 0, commands: 0, totalMs: 0 };
  const cachedLimit = limiter(310, 150);
  const now = clock;
  /** @type {Map<string, Room>} */
  const rooms = new Map();

  // На главной нет WebSocket. Держим отметку на три обновления списка,
  // общий cid для вкладок и комнат учитываем один раз. Наружу идут только суммы.
  const visitors = new Map();
  const visitorLimit = limiter(60, 250);
  function presence(req) {
    const time = now();
    for (const [id, seen] of visitors) {
      if (time - seen < 15000) break;
      visitors.delete(id);
    }
    const cid = clip(req.headers['x-client-id'], 40);
    if (cid && (visitors.has(cid) || (visitors.size < 10000 && visitorLimit(clientIp(req))))) {
      visitors.delete(cid);
      visitors.set(cid, time);
    }
    const ids = new Set(visitors.keys());
    let active = 0;
    for (const room of rooms.values()) {
      if (room.members.size) active++;
      for (const member of room.members.values()) ids.add(member.cid);
    }
    return { online: ids.size, active };
  }
  /** @type {Map<string, number>} распущенные комнаты → когда; код какое-то время не занимаем заново */
  const disbanded = new Map();
  const DISBAND_TTL = 6 * 60 * 60_000;

  // защита от флуда: добавление видео — это запрос к YouTube и строка в чате, незнакомое видео в /api/video —
  // три запроса наружу. Считаем по адресу: новая вкладка или чистый localStorage счёт не сбрасывают
  // shortcut: адрес берём целиком, меняя адреса внутри своего IPv6 /64 лимит обходят; сужать до /64, если начнут
  const addLimit = limiter(15, 2000);
  const infoLimit = limiter(20, 3000);
  const profileLimit = limiter(20, 700); // каждая смена внешности рассылается всей комнате
  // на Render перед нами Cloudflare: настоящий адрес в заголовке. Без него заголовок подделывается — не верим
  const clientIp = (req) => (process.env.RENDER_EXTERNAL_URL && req.headers['cf-connecting-ip']) || req.socket.remoteAddress;

  const roomCode = () => {
    const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
    let s = '';
    for (let i = 0; i < 6; i++) s += abc[crypto.randomInt(abc.length)];
    return rooms.has(s) || disbanded.has(s) ? roomCode() : s;
  };
  const validRoom = (s) => typeof s === 'string' && /^[a-z0-9-]{3,32}$/.test(s);

  class Room {
    constructor(id) {
      this.id = id;
      this.created = now();
      this.restoring = true;
      this.addTail = Promise.resolve();
      this.receipts = new Set();
      this.chatReceipts = new Set();
      this.pending = new Map();
      /** @type {Map<string, Member>} uid → участник (по одному на вкладку) */
      this.members = new Map();
      this.creatorCid = null; // кто создал комнату — только он может её распустить
      this.leaderCid = null; // ведущий — по постоянному id клиента, переживает перезагрузку страницы
      this.mods = new Set(); // cid модераторов
      this.banned = new Set(); // cid выгнанных: обратно не пускаем
      this.joinOrder = new Map(); // cid → когда впервые зашёл (для передачи короны)
      this.added = new Map(); // cid → сколько видео добавил, для карточки участника
      // listed — видна в списке на главной; рекламные вставки (SponsorBlock) пропускаются всегда
      this.settings = { open: true, listed: true, title: '' };
      this.sponsor = null; // { item, segs, detected? } — вставки текущего видео, segs = null, пока грузятся
      this.sbTimer = 0;
      this.player = { videoId: null, live: false, title: '', author: '', playing: false, pos: 0, at: now(), rate: 1, rev: 0, item: null };
      this.queue = [];
      this.chat = [];
      this.leaving = new Map(); // cid → таймер строки «выходит»
      this.emptySince = now();
      this.renames = new Map(); // cid → { from, timer }: новый ник объявляем, когда человек на нём остановился
    }

    /** ведущий среди подключённых: настоящий, если он тут, иначе самый давний участник */
    leader() {
      const cids = new Set([...this.members.values()].map((m) => m.cid));
      if (this.leaderCid && cids.has(this.leaderCid)) return this.leaderCid;
      // После рестарта первый вернувшийся гость не должен получить права ведущего.
      if (this.restoring) return null;
      let best = null,
        bestT = Infinity;
      for (const c of cids) {
        const t = this.joinOrder.get(c) ?? Infinity;
        if (t < bestT) ((best = c), (bestT = t));
      }
      return best;
    }
    role(cid) {
      if (cid === this.leader()) return 'leader';
      if (this.mods.has(cid)) return 'mod';
      return 'user';
    }
    /** Для ника выбираем случайный цвет из тех, которых в комнате нет. */
    freeColor() {
      const used = new Set([...this.members.values()].map((m) => m.color));
      const free = COLORS.filter((c) => !used.has(c));
      const from = free.length ? free : COLORS;
      return from[crypto.randomInt(from.length)];
    }
    canControl(cid) {
      return this.settings.open || this.role(cid) !== 'user';
    }
    isStaff(cid) {
      return this.role(cid) !== 'user';
    }

    position() {
      const p = this.player;
      if (p.live && p.playing && !p.pos) return 0; // ждём первую метку времени от плеера
      return p.playing ? p.pos + ((now() - p.at) / 1000) * p.rate : p.pos;
    }
    setPlayer(patch) {
      // позицию досчитываем до изменения: смена скорости или паузы не должна сдвигать время
      const pos = patch.pos ?? this.position();
      Object.assign(this.player, patch, { pos: Math.max(0, pos), at: now(), rev: this.player.rev + 1 });
    }
    playItem(item, startAt = 0) {
      if (!item) {
        this.setPlayer({ videoId: null, live: false, title: '', author: '', item: null, playing: false, pos: 0 });
        return;
      }
      this.setPlayer({
        videoId: item.videoId,
        live: false,
        title: item.title,
        author: item.author,
        item: item.id,
        playing: true,
        pos: startAt || item.start || 0,
      });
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
            who: m.who,
            name: m.name,
            color: m.color,
            avatar: m.avatar,
            status: m.status || undefined,
            since: this.joinOrder.get(m.cid),
            added: this.added.get(m.cid) ?? 0,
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
      ws.deliver(JSON.stringify(msg));
    }
    broadcast(msg) {
      const data = JSON.stringify(msg);
      for (const m of this.members.values()) m.ws.deliver(data, msg.t === 'room');
    }
    sync() {
      const ticket = backup && this.members.size ? backup.seal(snapshot(this.id)) : undefined;
      this.broadcast({ t: 'room', room: this.snapshot(), now: now(), ticket });
      this.armSponsor();
      if (rooms.get(this.id) === this) db.save(this.id);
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
      if (this.sponsor?.item !== p.item) {
        const id = p.videoId;
        const item = p.item;
        this.sponsor = { item, segs: null };
        info(id).then((info) => {
          if (stopping || rooms.get(this.id) !== this || this.player.item !== item) return;
          this.sponsor.segs = info.sponsor;
          if (info.live != null && info.live !== !!p.live && !this.sponsor.detected && p.playing) {
            this.setPlayer({ live: info.live, rate: 1, pos: 0 });
            this.sync();
            return;
          }
          this.armSponsor();
        });
        return;
      }
      const segs = this.sponsor.segs;
      if (p.live || !segs) return;
      const pos = this.position();
      const seg = segs.find(([a, b]) => a > pos - 1 && b > pos + 0.5);
      if (!seg) return;
      const rev = p.rev;
      this.sbTimer = setTimeout(
        () => {
          if (stopping || rooms.get(this.id) !== this || this.player.rev !== rev) return;
          this.setPlayer({ pos: seg[1] });
          this.say(`Пропущена реклама ${mmss(seg[0])}–${mmss(seg[1])} (SponsorBlock)`);
          this.sync();
        },
        Math.max(0, ((seg[0] - pos) / p.rate) * 1000),
      );
    }
    /** extra.play — что включили: клиент рисует карточку с обложкой; extra.add — что добавили в очередь: клиент
      склеивает подряд идущие добавления одного человека в одну строку; extra.visit — кто зашёл или вышел.
      Старые клиенты покажут text */
    say(text, from, extra) {
      const msg = {
        id: uid(10),
        ts: now(),
        text,
        ...(from ? { uid: from.id, who: from.who, name: from.name, color: from.color, avatar: from.avatar } : { sys: true }),
        ...extra,
      };
      this.chat.push(msg);
      if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
      this.broadcast({ t: 'chat', msg });
    }
  }

  /** @typedef {{ id: string, who: string, cid: string, name: string, color: string, avatar?: string, status?: string, ws: import('ws').WebSocket, room: Room, ip: string }} Member */

  function snapshot(id) {
    if (disbanded.has(id)) return { id, disbandedAt: disbanded.get(id) };
    const r = rooms.get(id);
    if (!r) return null;
    return {
      id,
      created: r.created,
      creatorCid: r.creatorCid,
      leaderCid: r.leaderCid,
      banned: [...r.banned],
      mods: [...r.mods],
      joinOrder: [...r.joinOrder],
      added: [...r.added],
      settings: { ...r.settings },
      queue: [...r.queue],
      receipts: [...r.receipts],
      player: { ...r.player, pos: r.position(), playing: !!r.player.live && r.player.playing, at: now() },
      emptySince: r.emptySince || now(),
    };
  }
  const db = writer(store, snapshot);
  function restore(data) {
    const { id, banned, mods, joinOrder, added, receipts, ...state } = data;
    const room = Object.assign(new Room(id), state, {
      banned: new Set(banned),
      mods: new Set(mods),
      joinOrder: new Map(joinOrder),
      added: new Map(added),
      receipts: new Set(receipts),
      restoring: true,
    });
    room.player.rev++;
    room.say('Сервер обновился — комната восстановлена');
    rooms.set(id, room);
  }
  for (const data of await store.load()) {
    const { id, disbandedAt } = data;
    if (!validRoom(id)) throw new Error('Некорректный код сохранённой комнаты');
    if (disbandedAt != null && now() - disbandedAt < DISBAND_TTL) {
      disbanded.set(id, disbandedAt);
    } else if (disbandedAt == null && now() - data.emptySince < ttl) {
      restore(data);
    } else await store.put(id, null);
  }

  function expire(id) {
    const r = rooms.get(id);
    if (r && !r.members.size && now() - r.emptySince >= ttl) {
      rooms.delete(id);
      clearTimeout(r.sbTimer);
      db.save(id);
    }
  }

  async function createRoom(req, res) {
    const cid = clip(req.headers['x-client-id'], 40);
    if (!cid) return json(res, 400, { error: 'client id required' });
    if (!createLimit(clientIp(req))) return json(res, 429, { error: 'too many rooms' });
    const room = new Room(roomCode());
    room.creatorCid = room.leaderCid = cid;
    room.settings.listed = req.headers['x-room-listed'] !== '0';
    rooms.set(room.id, room);
    if (!(await db.save(room.id))) {
      rooms.delete(room.id);
      db.save(room.id);
      return json(res, 503, { error: 'storage unavailable' });
    }
    return json(res, 201, { room: room.id });
  }

  // ───────── обработка сообщений ─────────

  const handlers = {
    async add(room, m, d, key) {
      if (!room.canControl(m.cid)) return 'Нет прав на добавление видео';
      const videoId = parseVideoId(d.url);
      if (!videoId) return 'Не похоже на ссылку YouTube';
      if (room.queue.length >= QUEUE_MAX) return 'Очередь переполнена';
      if (!(metaCache.has(videoId) ? cachedLimit : addLimit)(m.ip)) return 'Слишком много видео подряд — подожди пару секунд';
      // Сеть работает параллельно. Применение результатов — в порядке получения команд.
      const lookup = metadata(videoId).catch(() => undefined);
      const commit = async () => {
        const meta = await lookup;
        if (meta === undefined) return 'YouTube не ответил. Попробуй ещё раз';
        if (!meta) return 'Видео недоступно или приватное';
        if (stopping || rooms.get(room.id) !== room || !room.members.has(m.id) || room.banned.has(m.cid) || !room.canControl(m.cid))
          return 'Добавление отменено. Проверь подключение и права';
        if (room.queue.length >= QUEUE_MAX) return 'Очередь переполнена';
        const item = { id: uid(10), videoId, title: meta.title, author: meta.author, by: m.name, who: m.who, color: m.color, start: parseStart(d.url) };
        if (d.mode === 'now' || !room.player.videoId) {
          room.playItem(item);
          room.say(`${m.name} включает «${item.title}»`, null, { play: { vid: item.videoId, title: item.title, by: m.name } });
        } else {
          if (d.mode === 'next') room.queue.unshift(item);
          else room.queue.push(item);
          room.say(
            `${m.name} добавляет «${item.title}»${d.mode === 'next' ? ' следующим' : ''}`,
            null,
            d.mode === 'next' ? null : { add: { uid: m.id, by: m.name, title: item.title } },
          );
        }
        room.added.set(m.cid, (room.added.get(m.cid) ?? 0) + 1);
        if (key) remember(room.receipts, key);
        room.sync();
      };
      const result = room.addTail.then(commit);
      room.addTail = result.catch(() => {});
      return result;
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
      room.say(`${m.name} включает «${it.title}»`, null, { play: { vid: it.videoId, title: it.title, by: m.name } });
      room.sync();
    },
    skip(room, m) {
      if (!room.canControl(m.cid)) return deny(m);
      if (!room.player.videoId) return;
      room.say(`${m.name} пропускает видео`);
      room.next();
      room.sync();
    },
    // Одна временная метка эфира для всей комнаты. Повторные замеры и сообщения
    // от предыдущего ролика не должны сдвигать эфир у остальных зрителей.
    live(room, m, d) {
      if (!room.canControl(m.cid)) return deny(m);
      const p = room.player;
      if (!p.playing || (p.live && p.pos) || d.rev !== p.rev) return;
      const pos = num(d.pos, 0);
      if (!pos) return;
      if (room.sponsor?.item === p.item) room.sponsor.detected = true;
      room.setPlayer({ live: true, rate: 1, pos: pos + lag(d) });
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
      const edge = num(d.edge, 0);
      const pos = room.player.live ? (edge ? edge + lag(d) : 0) : num(d.pos, room.position()) + lag(d) * room.player.rate;
      room.setPlayer({ playing: true, pos });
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
      if (!text) return 'Пустое сообщение';
      if (now() - (m.lastChat ?? 0) < 350) return 'Подожди немного и отправь ещё раз'; // антифлуд
      m.lastChat = now();
      room.say(text, m);
    },
    // погладили котика под видео: мурлычет у всех, рядом — кто гладит. Клиент шлёт не чаще раза в секунду
    pet(room, m) {
      if (now() - (m.lastPet ?? 0) < 800) return;
      m.lastPet = now();
      room.broadcast({ t: 'pet', name: m.name, color: m.color });
    },
    // ник, персонаж и статус: в сообщении только то, что поменялось. Меняем во всех вкладках человека
    profile(room, m, d) {
      // отложенное раньше объединяем с новым: новое важнее, даже если это возврат к тому, что уже видят остальные
      const next = { ...m.held, ...look(d) };
      const name = clip(d.name, 24) || next.name;
      if (name) next.name = name;
      clearTimeout(m.later);
      m.held = null;
      const mine = [...room.members.values()].filter((x) => x.cid === m.cid);
      if (!Object.keys(next).some((key) => mine.some((x) => next[key] !== (x[key] ?? '')))) return;
      if (!profileLimit(m.cid, now())) {
        // слишком часто — применим, когда человек остановится
        m.held = next;
        m.later = setTimeout(() => !stopping && room.members.has(m.id) && handlers.profile(room, m, {}), 1500);
        return;
      }
      if (name && name !== m.name) rename(room, m);
      for (const x of mine) Object.assign(x, next);
      room.sync();
    },
    // вкладки, открытые до 1.22, умеют менять только ник
    name(room, m, d) {
      handlers.profile(room, m, { name: d.name });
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
      clearTimeout(room.sbTimer);
      db.save(room.id);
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
      db.save(room.id);
      room.say(`${m.name} выгоняет ${target.name}`);
    },
  };

  function remember(seen, key) {
    seen.add(key);
    if (seen.size > 600) seen.delete(seen.values().next().value);
  }

  // Повтор с тем же идентификатором после обрыва получает одно подтверждение.
  async function deliver(m, d, handle) {
    const room = m.room;
    const rid = clip(d.rid, 64);
    const key = JSON.stringify([m.cid, d.t, rid]);
    const seen = d.t === 'add' ? room.receipts : room.chatReceipts;
    let error;
    if (!rid) error = await handle(room, m, d);
    else if (!seen.has(key) || room.pending.has(key)) {
      let result = room.pending.get(key);
      if (!result) {
        result = Promise.resolve(handle(room, m, d, key))
          .then(async (reason) => {
            if (!reason && d.t === 'chat') remember(seen, key);
            if (!reason && d.t === 'add') await db.flush();
            return reason;
          })
          .finally(() => room.pending.delete(key));
        room.pending.set(key, result);
      }
      error = await result;
    }
    if (rid) room.send(m.ws, { t: 'ack', rid, error });
    else if (error) room.send(m.ws, { t: 'error', text: error });
  }

  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  // Сколько секунд назад нажали (at — время нажатия по серверным часам, клиент знает их по пингам).
  // У нажавшего видео всё это время уже играло дальше: без поправки комната отстала бы от него на задержку
  // сети, и после ответа сервера его плеер отскакивал бы назад. Не больше 5 с — на случай кривых часов
  // Поправка на время доставки команды плеера.
  const lag = (d) => (typeof d.at === 'number' && Number.isFinite(d.at) ? Math.min(5, Math.max(0, (now() - d.at) / 1000)) : 0);
  /** Перебирая ники, человек пишет в чат одну строку, а не по строке на каждый. */
  function rename(room, m) {
    const was = room.renames.get(m.cid);
    clearTimeout(was?.timer);
    const from = was?.from ?? m.name;
    const timer = setTimeout(() => {
      room.renames.delete(m.cid);
      if (!stopping && rooms.get(room.id) === room && m.name !== from) room.say(`${from} теперь ${m.name}`);
    }, RENAME_MS);
    room.renames.set(m.cid, { from, timer });
  }
  const visitor = (m) => ({ who: m.who, name: m.name, color: m.color, avatar: m.avatar });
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
    '.webm': 'video/webm',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
  };

  // плеер — iframe API YouTube, обложки и раскадровки — i.ytimg.com; frame-ancestors запрещает встраивать сайт в чужой iframe
  const CSP =
    "default-src 'self'; script-src 'self' https://www.youtube.com; frame-src https://www.youtube.com; img-src 'self' data: https://i.ytimg.com; " +
    "style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

  function json(res, code, body) {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const plural = (n, one, few, many) => {
    const d = n % 10,
      h = n % 100;
    return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  };

  /** Превью ссылки /r/<код> в мессенджерах: название комнаты, что играет, сколько внутри, обложка видео. */
  function roomPreview(html, id) {
    const room = rooms.get(id);
    const r = room?.settings.listed ? room : null;
    const title = (r?.settings.title || `Комната ${id}`) + ' · divan.watch';
    let desc = 'Заходи — смотрим YouTube вместе. Пауза и перемотка у всех сразу.';
    if (r?.player.videoId) {
      const n = new Set([...r.members.values()].map((m) => m.cid)).size;
      desc =
        `Сейчас: «${r.player.title}»` +
        (n ? ` · ${n} ${plural(n, 'человек смотрит', 'человека смотрят', 'человек смотрят')}` : '') +
        '. Заходи!';
    }
    const tags = `<meta name="robots" content="noindex" />`;
    return (
      html
        // og:url и canonical
        .replaceAll('"https://divan.watch/"', `"https://divan.watch/r/${id}"`)
        // играет видео — вместо общей картинки сайта его обложка
        .replace(
          /(<meta property="og:image" content=")[^"]*/,
          (_, a) => a + (r?.player.videoId ? `https://i.ytimg.com/vi/${r.player.videoId}/hqdefault.jpg` : 'https://divan.watch/og.png'),
        )
        // замена функцией: «$10» в названии иначе читается как шаблон replace
        .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
        .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + esc(title))
        .replace(/(<meta property="og:description" content=")[^"]*/, (_, a) => a + esc(desc))
        .replace('</head>', tags + '</head>')
    );
  }

  const server = http.createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('strict-transport-security', 'max-age=31536000');
    res.setHeader('content-security-policy', CSP);
    // не строже: без адреса сайта плеер YouTube не запускается (ошибка 153)
    res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    // синхронная ошибка (кривой URL вроде «//», \0 в пути для fs.stat) иначе роняет весь процесс
    try {
      handle(req, res);
    } catch {
      if (!res.headersSent) json(res, 400, { error: 'bad request' });
    }
  });

  function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/new' && req.method === 'POST')
      return createRoom(req, res).catch(() => json(res, 503, { error: 'storage unavailable' }));
    if (url.pathname === '/api/health') return json(res, db.healthy() ? 200 : 503, { ok: db.healthy() });
    if (url.pathname === '/api/catalog') {
      return lookup(url.searchParams, clientIp(req))
        .then(([status, data]) => {
          for (const { id, title, author } of data.items ?? []) {
            metaCache.set(id, { title: clip(title, 200) || id, author: clip(author, 100) });
            if (metaCache.size > 5000) metaCache.delete(metaCache.keys().next().value);
          }
          json(res, status, data);
        })
        .catch(() => json(res, 502, { error: 'YouTube недоступен' }));
    }
    if (url.pathname === '/api/presence') return json(res, 200, presence(req));
    if (url.pathname === '/api/rooms') {
      // список комнат для главной: кто внутри, что играет
      const list = [...rooms.values()]
        .filter((r) => r.settings.listed && r.members.size > 0)
        .map((r) => {
          const users = r.snapshot().users.map((u) => ({ name: u.name, color: u.color, role: u.role, avatar: u.avatar }));
          return {
            id: r.id,
            title: r.settings.title,
            users,
            videoId: r.player.videoId,
            live: !!r.player.live,
            video: r.player.title,
            author: r.player.author,
            playing: r.player.playing,
            queue: r.queue.length,
          };
        })
        .sort((a, b) => b.users.length - a.users.length || Number(!!b.videoId) - Number(!!a.videoId))
        .slice(0, 48);
      return json(res, 200, { rooms: list, ...presence(req) });
    }
    const vi = url.pathname.match(/^\/api\/video\/([\w-]{11})$/);
    if (vi) {
      // в счёт идут только незнакомые видео: готовое из кэша наружу не ходит
      if (!cachedInfo(vi[1]) && !infoLimit(clientIp(req))) return json(res, 429, { error: 'too many requests' });
      info(vi[1]).then(
        (data) => json(res, 200, data),
        () => json(res, 502, { error: 'youtube unavailable' }),
      );
      return;
    }
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'not found' });

    // статика из dist/, всё остальное — index.html (маршруты SPA)
    let file;
    try {
      file = path.join(dist, decodeURIComponent(url.pathname));
    } catch {
      return json(res, 400, { error: 'bad path' });
    }
    if (!(file + path.sep).startsWith(dist + path.sep)) return json(res, 400, { error: 'bad path' });
    fs.stat(file, (err, st) => {
      // незнакомый адрес — та же страница (приложение покажет «не найдено»), но с кодом 404 для поисковиков
      let status = 200;
      if (err || !st.isFile()) {
        file = path.join(dist, 'index.html');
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

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: backup ? 1024 * 1024 : 16 * 1024,
    verifyClient: ({ req }, done) => done(joinLimit(clientIp(req)), 429), // клиент повторит сам, с растущей паузой
  });

  wss.on('connection', (ws, req) => {
    /** @type {Member | null} */
    let me = null;
    ws.deliver = outbox(ws, stats);
    const ip = clientIp(req);
    ws.isAlive = true;
    ws.on('error', () => {}); // битый или слишком большой кадр: ws закроет только это соединение, без обработчика падает весь процесс
    ws.on('pong', () => (ws.isAlive = true));
    // вкладка входит в комнату сразу; кто молчит, только занимает соединение
    const idle = setTimeout(() => me || ws.terminate(), joinWait);
    ws.on('close', () => clearTimeout(idle));

    // отклонённый промис слушателя без catch завершает процесс — со всеми комнатами
    ws.on('message', (raw) => onMessage(raw).catch((e) => console.error('ws message', e)));

    async function onMessage(raw) {
      if (!messageLimit(ip)) return ws.terminate(); // не молчим, а обрываем: иначе поток так и занимал бы сервер
      let d;
      try {
        d = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!d || typeof d.t !== 'string') return;
      if (raw.length > 16 * 1024 && d.t !== 'join') return ws.close(1009);
      if (d.t === 'ping') return ws.deliver(JSON.stringify({ t: 'pong', c: d.c, s: now() }));

      if (d.t === 'join') {
        if (me || !validRoom(d.room)) return;
        if (disbanded.has(d.room)) {
          ws.deliver(JSON.stringify({ t: 'disbanded' }));
          return ws.close(4002, 'disbanded');
        }
        expire(d.room);
        if (!rooms.has(d.room) && backup) {
          const saved = backup.read(d.ticket, d.room, now(), ttl);
          if (saved) restore(saved);
        }
        const room = rooms.get(d.room);
        if (!room) {
          // Версия 1.18.1 понимает только disbanded, иначе она переподключается по кругу.
          ws.deliver(JSON.stringify({ t: d.protocol === 2 ? 'missing' : 'disbanded' }));
          return ws.close(4004, 'missing');
        }
        const cid = clip(d.cid, 40) || uid(12);
        if (room.banned.has(cid)) {
          room.send(ws, { t: 'kicked' });
          return ws.close(4001, 'kicked');
        }
        const fresh = !room.joinOrder.has(cid);
        if (fresh) room.joinOrder.set(cid, now());
        if (!fresh) stats.reconnects++;
        if (cid === room.leaderCid || cid === room.creatorCid) room.restoring = false;
        const sameCid = [...room.members.values()].find((x) => x.cid === cid);
        const looks = look(d);
        const name = clip(d.name, 24);
        me = {
          id: uid(10),
          // видимый всем постоянный id: переживает переподключение, а сам cid по нему не узнать
          who: crypto.createHash('sha256').update(room.id + ':' + cid).digest('base64url').slice(0, 12),
          legacy: d.protocol !== 2,
          cid,
          name: name || sameCid?.name || 'Гость',
          avatar: looks.avatar ?? sameCid?.avatar,
          status: looks.status ?? sameCid?.status,
          color: sameCid?.color ?? room.freeColor(),
          ws,
          room,
          ip,
        };
        // другие вкладки человека (или ещё не закрытое старое соединение) получают ту же внешность
        for (const x of room.members.values())
          if (x.cid === cid) Object.assign(x, { name: me.name, avatar: me.avatar, status: me.status });
        room.members.set(me.id, me);
        room.emptySince = 0;
        room.send(ws, { t: 'welcome', you: me.id, room: room.snapshot(), chat: room.chat, now: now() });
        const back = room.leaving.get(cid);
        if (back) {
          clearTimeout(back); // перезагрузил страницу — ни «выходит», ни «заходит»
          room.leaving.delete(cid);
        } else if (!sameCid) room.say(`${me.name} заходит в комнату`, null, { visit: visitor(me) });
        room.sync();
        return;
      }
      if (!me || stopping || me.room.banned.has(me.cid) || rooms.get(me.room.id) !== me.room) return;
      if (me.legacy && ['skip', 'rate', 'ended'].includes(d.t) && d.item === undefined) d.item = me.room.player.item;
      if (me.room.player.live && ['seek', 'rate'].includes(d.t)) return;
      if (['play', 'pause', 'seek', 'rate', 'skip', 'ended', 'live'].includes(d.t) && (!me.room.player.item || d.item !== me.room.player.item)) return;
      // повтор действия плеера, на которое клиент не дождался ответа: применяем, только если комната с тех пор
      // не менялась. Иначе первое сообщение уже дошло (потерялся ответ) или его перебило чужое действие
      if (d.base !== undefined && d.base !== me.room.player.rev) return;
      const h = Object.hasOwn(handlers, d.t) ? handlers[d.t] : null;
      if (h) {
        try {
          const start = performance.now();
          if (d.t === 'add' || d.t === 'chat') await deliver(me, d, h);
          else await h(me.room, me, d);
          stats.commands++;
          stats.totalMs += performance.now() - start;
        } catch (e) {
          console.error('handler', d.t, e);
        }
      }
    }

    ws.on('close', () => {
      if (!me || stopping) return;
      const room = me.room;
      if (!room.members.delete(me.id)) return; // комнату распустили — участников уже нет
      const stillHere = [...room.members.values()].some((x) => x.cid === me.cid);
      // «выходит» — только если за 5 с не вернулся: перезагрузка и обрыв сети не засоряют чат
      if (!stillHere && !room.leaving.has(me.cid) && !room.banned.has(me.cid)) {
        // выгнанного уже проводили «выгоняет»
        const { cid, name } = me;
        const visit = { ...visitor(me), out: true };
        room.leaving.set(
          cid,
          setTimeout(() => room.leaving.delete(cid) && rooms.get(room.id) === room && room.say(`${name} выходит`, null, { visit }), 5000),
        );
      }
      if (room.members.size === 0) {
        room.emptySince = now();
        // никого нет — ставим на паузу, чтобы вернувшиеся продолжили с того же места
        if (room.player.playing && !room.player.live) room.setPlayer({ playing: false });
      }
      room.sync();
    });
  });

  // пинг соединений и уборка пустых комнат
  const sweep = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
    visitorLimit.sweep();
    createLimit.sweep();
    joinLimit.sweep();
    messageLimit.sweep();
    cachedLimit.sweep();
    addLimit.sweep();
    infoLimit.sweep();
    profileLimit.sweep(now());
    for (const [id, t] of disbanded)
      if (now() - t >= DISBAND_TTL) {
        disbanded.delete(id);
        db.save(id);
      }
    for (const id of rooms.keys()) expire(id);
    if (stats.commands || stats.dropped || stats.reconnects) {
      console.log('rooms', { ...stats, avgMs: Math.round(stats.totalMs / (stats.commands || 1)) });
      for (const key in stats) stats[key] = 0;
    }
  }, 30_000);

  const checkpoint = setInterval(() => {
    for (const room of rooms.values())
      if (room.members.size) {
        db.save(room.id);
        if (backup) room.broadcast({ t: 'backup', ticket: backup.seal(snapshot(room.id)) });
      }
    db.flush();
  }, 10_000);

  let stopping = false;
  async function close() {
    stopping = true;
    clearInterval(sweep);
    clearInterval(checkpoint);
    for (const ws of wss.clients) ws.terminate();
    for (const room of rooms.values()) {
      clearTimeout(room.sbTimer);
      for (const timer of room.leaving.values()) clearTimeout(timer);
      for (const { timer } of room.renames.values()) clearTimeout(timer);
      if (room.members.size) db.save(room.id);
    }
    await new Promise((resolve) => server.close(resolve));
    await db.flush();
    await store.close?.();
  }
  return { server, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server, close } = await createServer();
  process.once('SIGTERM', () => close());
  process.once('SIGINT', () => close());
  // бесплатный Render усыпляет сервис через 15 минут без входящих запросов, и первый заход потом грузится ~50 с.
  // Стучимся сами к себе через внешний адрес (он идёт через балансировщик Render и считается заходом)
  if (process.env.RENDER_EXTERNAL_URL) {
    setInterval(
      () => fetch(process.env.RENDER_EXTERNAL_URL + '/api/health', { signal: AbortSignal.timeout(10_000) }).catch(() => {}),
      10 * 60_000,
    ).unref();
  }

  server.listen(PORT, () => console.log(`divan.watch: http://localhost:${PORT}`));
}
