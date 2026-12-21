import { useCallback, useEffect, useRef, useState } from 'react';
import type { Profile } from './profile.ts';
import { clientId } from './util.ts';

export type Role = 'leader' | 'mod' | 'user';

export interface PlayerState {
  live?: boolean;
  videoId: string | null;
  title: string;
  author: string;
  playing: boolean;
  pos: number; // позиция в момент at (секунды)
  at: number; // серверное время, мс
  rate: number;
  rev: number;
  item: string | null;
}
export interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  author: string;
  by: string;
  who?: string; // User.who добавившего; в очередях, сохранённых до 1.22.1, его нет
  color?: string; // цвет добавившего; в очередях, сохранённых до этого поля, его нет
  start: number;
}
export interface User {
  id: string;
  ids: string[]; // все вкладки этого человека
  who: string; // постоянный id: не меняется при переподключении
  name: string;
  color: string;
  avatar?: string; // нет у вкладок, открытых до появления героев
  status?: string;
  since: number; // когда впервые зашёл
  added: number; // сколько видео добавил
  role: Role;
  creator?: boolean; // создал комнату — может её распустить
}
export interface RoomState {
  id: string;
  settings: { open: boolean; listed: boolean; title: string };
  player: PlayerState;
  queue: QueueItem[];
  users: User[];
}
export interface ChatMsg {
  id: string;
  ts: number;
  text: string;
  sys?: boolean;
  uid?: string;
  who?: string; // User.who автора
  name?: string;
  color?: string;
  avatar?: string; // только готовый герой; своя картинка — в User
  visit?: { who: string; name: string; color: string; avatar?: string; out?: boolean }; // зашёл или вышел
  play?: { vid: string; title: string; by: string }; // «включает» — карточка с обложкой
  add?: { uid: string; by: string; title: string }; // «добавляет в очередь» — подряд идущие склеиваются
}

/** кто-то в комнате погладил котика; n растёт с каждым поглаживанием */
export interface Pet {
  name: string;
  color: string;
  n: number;
}

export type Status = 'connecting' | 'open' | 'reconnecting' | 'kicked' | 'disbanded' | 'missing';
export type Submit = (msg: Record<string, unknown>) => Promise<string | undefined>;

/** Позиция плеера сейчас — по серверным часам. */
export function expectedPos(p: PlayerState, serverNow: number) {
  return p.playing ? p.pos + ((serverNow - p.at) / 1000) * p.rate : p.pos;
}

/**
 * Подключение к комнате: WebSocket с автопереподключением и сверкой часов.
 * offset — на сколько серверные часы впереди наших; serverNow() = Date.now() + offset.
 */
export function useRoom(roomId: string, profile: Profile | null) {
  const [status, setStatus] = useState<Status>('connecting');
  const [room, setRoom] = useState<RoomState | null>(null);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [you, setYou] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [pet, setPet] = useState<Pet | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const pending = useRef(new Map<string, { send: (socket: WebSocket) => void; done: (error?: string) => void }>());
  const offset = useRef(0);
  const bestRtt = useRef(Infinity);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const sent = useRef(profile); // что о нас уже знает сервер
  const serverNow = useCallback(() => Date.now() + offset.current, []);
  const send = useCallback((msg: Record<string, unknown>) => {
    const s = ws.current;
    if (s && s.readyState === WebSocket.OPEN) s.send(JSON.stringify(msg));
  }, []);
  const notify = useCallback((text: string) => setToast((t) => ({ text, n: (t?.n ?? 0) + 1 })), []);

  const submit = useCallback<Submit>((msg) => new Promise(resolve => {
    const sock = ws.current;
    if (!sock || sock.readyState !== WebSocket.OPEN || status !== 'open') {
      resolve('Связь потеряна. Повтори после подключения');
      return;
    }
    const rid = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    const data = JSON.stringify({ ...msg, rid });
    if (new Blob([data]).size > 16000) return resolve('Слишком длинная ссылка');
    let timer: number;
    const request = {
      send(socket: WebSocket) {
        clearTimeout(timer);
        socket.send(data);
        timer = window.setTimeout(() => {
          if (pending.current.has(rid)) socket.close();
        }, 15000);
      },
      done(error?: string) {
        clearTimeout(timer);
        resolve(error);
      },
    };
    pending.current.set(rid, request);
    request.send(sock);
  }), [status]);

  const ready = !!profile;
  useEffect(() => {
    if (!ready) return;
    let closed = false;
    let retry = 0;
    let timer = 0;
    let pinger = 0;
    let ticket: string | undefined;
    const mine = new Set<string>();
    let been = false; // уже были в комнате: теперь пустой статус значит «убрал», а не «в этой вкладке не ставил»
    const joinMsg = () => {
      sent.current = profileRef.current;
      const { status: mood, ...looks } = profileRef.current!;
      return JSON.stringify({ t: 'join', protocol: 2, room: roomId, ...looks, status: mood || (been ? '' : undefined), cid: clientId(), ticket });
    };

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const sock = new WebSocket(`${proto}://${location.host}/ws`);
      ws.current = sock;

      let waitSince = 0; // когда ушёл пинг, после которого от сервера ещё ничего не пришло
      const ping = () => {
        if (sock.readyState !== WebSocket.OPEN) return;
        sock.send(JSON.stringify({ t: 'ping', c: Date.now() }));
        if (!waitSince) waitSince = Date.now();
      };
      // Соединение может умереть молча: сменилась сеть, переподключился VPN, компьютер поспал. Браузер ещё
      // долго считает его открытым, а всё отправленное пропадает. Поэтому пингуем раз в 5 с, и если после
      // пинга 10 с не пришло ничего — бросаем это соединение и сразу подключаемся заново
      const watch = () => {
        if (!waitSince || Date.now() - waitSince <= 10_000) return ping();
        sock.onclose = sock.onmessage = null;
        clearInterval(pinger);

        setStatus('reconnecting');
        connect();
        // старое закрываем, когда новое уже вошло в комнату: если оно всё-таки было живо, остальные не увидят «вышел — зашёл»
        setTimeout(() => sock.close(), 3000);
      };
      sock.onopen = () => {
        if (closed || sock !== ws.current) return sock.close();
        bestRtt.current = Infinity;
        sock.send(joinMsg());
        // пачка пингов при входе, потом — раз в 5 с: берём замер с самым коротким откликом
        for (let i = 0; i < 6; i++) setTimeout(ping, i * 150);
        pinger = window.setInterval(watch, 5000);
      };
      sock.onmessage = (ev) => {
        if (closed || sock !== ws.current) return;
        waitSince = 0;
        const d = JSON.parse(ev.data);
        switch (d.t) {
          case 'pong': {
            const t = Date.now();
            const rtt = t - d.c;
            // старые лучшие замеры понемногу «стареют» (×1,1 за 15 с), чтобы часы подстраивались под смену сети
            bestRtt.current *= 1.032;
            if (rtt <= bestRtt.current) {
              bestRtt.current = rtt;
              offset.current = d.s - (d.c + rtt / 2);
            }
            break;
          }
          case 'welcome':
            retry = 0;
            been = true;
            setYou(d.you);
            setRoom(d.room);

            mine.add(d.you);
            // нашего последнего сообщения у сервера нет — значит, он перезапускался: свою историю не стираем.
            // После переподключения у нас новый id: свои старые сообщения перевешиваем на него, иначе они «чужие»
            setChat((c) =>
              (c.length && !d.chat.some((m: ChatMsg) => m.id === c[c.length - 1].id) ? [...c, ...d.chat].slice(-200) : (d.chat as ChatMsg[])).map((m) =>
                m.uid && mine.has(m.uid) ? { ...m, uid: d.you } : m,
              ),
            );
            setStatus('open');
            for (const request of pending.current.values()) request.send(sock);
            break;
          case 'ack':
            pending.current.get(d.rid)?.done(d.error);
            pending.current.delete(d.rid);
            break;
          case 'missing':
            closed = true;
            setStatus('missing');
            break;
          case 'backup':
            ticket = d.ticket;
            break;
          case 'room':
            ticket = d.ticket;
            setRoom(d.room);
            break;
          case 'chat':
            setChat((c) => (c.length > 200 ? [...c.slice(-150), d.msg] : [...c, d.msg]));
            break;
          case 'error':
            notify(d.text);
            break;
          case 'pet':
            setPet((p) => ({ name: d.name, color: d.color, n: (p?.n ?? 0) + 1 }));
            break;
          case 'kicked':
            closed = true;
            setStatus('kicked');
            break;
          case 'disbanded':
            closed = true;
            setStatus('disbanded');
            break;
        }
      };
      sock.onclose = () => {
        clearInterval(pinger);
        if (closed) return;

        setStatus('reconnecting');
        timer = window.setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
      };
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(pinger);
      for (const request of pending.current.values()) request.done('Соединение закрыто');
      pending.current.clear();
      ws.current?.close();
      ws.current = null;
    };
  }, [roomId, ready, notify]);

  // Смена профиля без переподключения; перебирая героев, шлём только того, на котором остановились.
  // И только поменявшееся: иначе вторая вкладка со старой копией вернула бы прежнюю внешность
  useEffect(() => {
    if (!profile || status !== 'open') return;
    const t = setTimeout(() => {
      const fresh = Object.entries(profile).filter(([k, v]) => v !== sent.current?.[k as keyof Profile]);
      sent.current = profile;
      if (fresh.length) send({ t: 'profile', ...Object.fromEntries(fresh) });
    }, 250);
    return () => clearTimeout(t);
  }, [profile, status, send]);

  return { status, room, chat, you, send, submit, serverNow, toast, notify, pet };
}
