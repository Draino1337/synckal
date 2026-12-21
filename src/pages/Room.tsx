import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRoom, type User } from '../lib/room.ts';
import { usePrefs } from '../lib/prefs.ts';
import { loadProfile, saveProfile, type Profile } from '../lib/profile.ts';
import { chime } from '../lib/sound.ts';
import { createRoom, findYoutube, store, useInvite } from '../lib/util.ts';
import { go, link } from '../router.ts';
import { Player } from '../components/Player.tsx';
import { Queue, QueueAdd } from '../components/Queue.tsx';
import { Chat } from '../components/Chat.tsx';
import { Couch } from '../components/Couch.tsx';
import { Sheet, useWide } from '../components/Sheet.tsx';
import { ProfileEditor } from '../components/ProfileEditor.tsx';
import { facts, People, Person, RoleChip } from '../components/People.tsx';
import { Settings } from '../components/Settings.tsx';
import { Warp } from '../components/Warp.tsx';
import { Welcome } from '../components/Welcome.tsx';
import { Icon } from '../components/Icon.tsx';
import { useVideoInfo } from '../lib/videoInfo.ts';
import { Votes } from '../components/Votes.tsx';
import { RoomScene } from '../components/RoomScene.tsx';
import { LostSofa } from '../components/LostSofa.tsx';
import { RoomCat } from '../components/RoomCat.tsx';

/** Что открыто поверх правой колонки: свой профиль, настройки, все участники или карточка одного (по User.who). */
type View = 'me' | 'settings' | 'people' | { who: string; back?: boolean } | null;

export function Room({ id, onPresence }: { id: string; onPresence: (present: boolean) => void }) {
  const [profile, setProfile] = useState<Profile | null>(loadProfile);
  // статус в браузере не хранится, поэтому остальным вкладкам сообщаем о нём сами
  const moods = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const channel = new BroadcastChannel('synckal:status');
    channel.onmessage = (e) => setProfile((p) => p && { ...p, status: String(e.data) });
    moods.current = channel;
    return () => channel.close();
  }, []);
  const change = useCallback((patch: Partial<Profile>) => {
    saveProfile(patch);
    if (patch.status !== undefined) moods.current?.postMessage(patch.status);
    setProfile((p) => p && { ...p, ...patch });
  }, []);
  // внешность сменили в другой вкладке — подхватываем
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (/^synckal:(name|avatar|color)$/.test(e.key ?? '')) setProfile((p) => p && { ...p, ...loadProfile(), status: p.status });
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  // Однократный признак создания. При возврате через историю это уже обычный вход.
  const [created] = useState(() => history.state?.created === location.pathname);
  useEffect(() => {
    if (created && history.state?.created === location.pathname) history.replaceState(null, '');
  }, [created]);
  const [view, setView] = useState<View>(null);
  const [met, setMet] = useState(() => store.get('met') === '1'); // свой профиль уже открывали
  const [mention, setMention] = useState<{ name: string } | null>(null); // к кому обратиться в чате
  const prefs = usePrefs();
  const wide = useWide();
  const [copied, copy] = useInvite(id);
  const { status, room, chat, you, send, submit, serverNow, toast, notify, pet } = useRoom(id, profile);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const online = status === 'open';
  // На главной показываем отлёт только после обычного выхода, без повтора после роспуска.
  const present = !!room && (online || status === 'reconnecting');
  useEffect(() => onPresence(present), [present, onPresence]);
  const info = useVideoInfo(room?.player.videoId ?? null);
  const [toastOn, setToastOn] = useState(false);

  const me = room?.users.find((u) => !!you && u.ids.includes(you));
  // цвет подбирает сервер, чтобы в комнате не повторялся; дальше он закреплён за человеком
  const given = me?.color;
  useEffect(() => {
    if (given && profile && !profile.color) change({ color: given });
  }, [given, profile, change]);
  // вкладку открыли, когда статус уже стоял, — берём его у сервера; дальше вкладки сообщают о нём друг другу
  const mood = me?.status;
  const adopted = useRef(false);
  useEffect(() => {
    if (!you || adopted.current) return;
    adopted.current = true;
    if (mood) change({ status: mood });
  }, [you, mood, change]);
  // помним всех, кого видели: у сообщений вышедшего из комнаты остаётся его герой
  const known = useRef(new Map<string, User>());
  room?.users.forEach((u) => known.current.set(u.who, u));
  const who = view && typeof view === 'object' ? room?.users.find((u) => u.who === view.who) : undefined;
  const gone = !!room && !!view && typeof view === 'object' && !who;
  useEffect(() => {
    if (gone) setView(null);
  }, [gone]);
  const openMe = () => {
    store.set('met', '1');
    setMet(true);
    setView('me');
  };
  const openUser = (u: User, back?: boolean) => (u === me ? openMe() : setView({ who: u.who, back }));
  // чат и очередь — вкладки одной панели; пока открыта очередь, считаем непрочитанные сообщения
  const [tab, setTab] = useState<'chat' | 'queue'>('chat');
  const [seenTs, setSeenTs] = useState(0);
  const [dur, setDur] = useState(0); // длина видео — её знает только плеер, нужна карточке «сейчас» в очереди
  // считаем по времени, а не по числу: длинный чат обрезается, и счётчик по количеству замирал на нуле
  const said = chat.filter((m) => !m.sys);
  const newest = said[said.length - 1];
  const lastTs = newest?.ts ?? 0;
  // сигнал о чужом сообщении; то, что было написано до входа, не в счёт
  const heard = useRef<string | null>(null);
  const inside = !!room;
  useEffect(() => {
    if (!inside) return;
    const first = heard.current === null;
    if (heard.current === (newest?.id ?? '')) return;
    heard.current = newest?.id ?? '';
    if (!first && prefs.sound && newest && newest.who !== me?.who) chime();
  }, [inside, newest, prefs.sound, me?.who]);
  useEffect(() => {
    if (tab === 'chat') setSeenTs(lastTs);
  }, [tab, lastTs]);
  const unread = tab === 'queue' ? said.filter((m) => m.ts > seenTs).length : 0;
  // вкладка браузера в фоне: считаем сообщения, пришедшие после ухода, и показываем число в заголовке
  const [awayAt, setAwayAt] = useState<number | null>(null);
  useEffect(() => {
    const on = () => setAwayAt(document.hidden ? serverNow() : null);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [serverNow]);
  const missed = awayAt === null ? 0 : chat.filter((m) => !m.sys && m.ts > awayAt).length;

  // Ctrl+V со ссылкой YouTube где угодно, кроме полей ввода: ничего не играет — включаем, иначе в очередь
  // (так сервер и поступает с «add» без режима)
  const playing = !!room?.player.videoId;
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return;
      if (document.querySelector('dialog:modal')) return;
      const raw = e.clipboardData?.getData('text').trim() ?? '';
      if (/\s/.test(raw)) return;
      const url = findYoutube(raw);
      if (!url) return;
      e.preventDefault();
      submit({ t: 'add', url }).then(error => error && notify(error));
      notify(playing ? 'Добавляю в очередь…' : 'Включаю видео…');
    };
    document.addEventListener('paste', on);
    return () => document.removeEventListener('paste', on);
  }, [submit, notify, playing]);

  // Уведомление — в верхнем слое браузера, иначе его закрывало бы окно, открытое на весь экран телефона.
  // Каждый раз открываем заново: последний открытый лежит выше
  const toastEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toast) return;
    const el = toastEl.current;
    if (el?.showPopover) {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    }
    setToastOn(true);
    const t = setTimeout(() => setToastOn(false), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const t = room?.player.title;
    document.title = (missed ? `(${missed}) ` : '') + (t ? `▶ ${t} · ` : '') + (room?.settings.title || `Комната ${id}`) + ' · divan.watch';
    return () => {
      document.title = 'divan.watch — смотрим YouTube вместе';
    };
  }, [room?.player.title, room?.settings.title, id, missed]);

  if (!profile) return <Welcome onDone={(p) => (saveProfile(p), setProfile(p))} />;

  if (status === 'missing') return (
    <div className="wrap lost">
      <LostSofa />
      <h1>Комната больше не существует</h1>
      <p>Проверь код или создай новую комнату по ссылке.</p>
      <div className="empty-acts">
        <a className="btn btn-ghost" href="/" onClick={link}>Проверить код</a>
        <button className="btn btn-primary" disabled={creating} onClick={async () => {
          setCreating(true);
          try { go(await createRoom(false), { created: true }); }
          catch { setCreating(false); setCreateError('Не удалось создать комнату. Попробуй ещё раз.'); }
        }}>Создать новую</button>
      </div>
      {createError && <p role="alert">{createError}</p>}
    </div>
  );

  if (status === 'disbanded')
    return (
      <div className="wrap lost farewell">
        <RoomScene mode="disband" />
        <h1>Комнату распустили</h1>
        <p>Создатель закрыл эту комнату. Можно создать свою — это один клик.</p>
        <a className="btn btn-primary" href="/" onClick={link}>
          На главную
        </a>
      </div>
    );

  if (status === 'kicked')
    return (
      <>
        <RoomScene key="leave" mode="leave" />
        <div className="wrap lost">
          <LostSofa />
          <h1>Тебя выгнали из комнаты</h1>
          <p>Ведущий или модератор убрал тебя из этой комнаты.</p>
          <a className="btn btn-primary" href="/" onClick={link}>
            На главную
          </a>
        </div>
      </>
    );

  const arrival = <RoomScene id={id} mode={created ? 'create' : 'join'} />;
  if (!room)
    return (
      <>
      {arrival}
      <div className="wrap lost is-loading">
        <p className="loading">
          Подключаемся к комнате<i className="caret" />
        </p>
      </div>
      </>
    );

  const myRole = me?.role ?? 'user';
  const canControl = room.settings.open || myRole !== 'user';
  const users = [...room.users].sort((a, b) => Number(b === me) - Number(a === me)); // я — первый, остальные по порядку входа
  const close = () => setView(null);

  return (
    <>
    {arrival}
    <div className="room">
      <div className="room-grid">
        <div className="room-main">
          <div className="room-play">
            <QueueAdd canControl={canControl} item={room.player.item} submit={submit} notify={notify} online={online} send={send} />
            <div className="room-stage">
              <Player invite={copy} copied={copied} player={room.player} serverNow={serverNow} canControl={canControl} send={send} notify={notify} info={info} onDur={setDur} />
              {status === 'reconnecting' && <span className="room-warn px px-raised">Связь потеряна, переподключаемся…</span>}
            </div>
            <div className={room.player.videoId ? 'now-row now-glass px' : 'now-row'}>
              <div className="now">
                {room.player.videoId && (
                  <>
                    <h2 className="now-title" title={room.player.title}>
                      {room.player.title}
                    </h2>
                    {room.player.author && <small title={room.player.author}>{room.player.author}</small>}
                  </>
                )}
              </div>
              {room.player.videoId && <Votes info={info} />}
              <RoomCat
                playing={!!room.player.videoId && room.player.playing}
                users={room.users}
                pet={pet}
                onPet={() => send({ t: 'pet' })}
                msg={newest?.id}
              />
            </div>
          </div>
        </div>
        <aside className="room-side">
          <div className="side-in" inert={!!view && wide}>
          <Couch
            room={room}
            users={users}
            me={me}
            last={newest}
            fresh={!met}
            leader={myRole === 'leader'}
            copied={copied}
            onInvite={copy}
            onOpen={openUser}
            onPeople={() => setView('people')}
            onSettings={() => setView('settings')}
          />
          <section className="feed px" data-text={prefs.text}>
            <div className="feed-tabs px px-well" role="tablist" aria-label="Чат и очередь">
              <span aria-hidden="true" className={tab === 'chat' ? 'feed-slider' : 'feed-slider is-queue'} />
              <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'feed-tab is-on' : 'feed-tab'} onClick={() => setTab('chat')}>
                <Icon name="chat" size={14} /> Чат
                {unread > 0 && <b className="feed-badge">{unread > 99 ? '99+' : unread}</b>}
              </button>
              <button role="tab" aria-selected={tab === 'queue'} className={tab === 'queue' ? 'feed-tab is-on' : 'feed-tab'} onClick={() => setTab('queue')}>
                <Icon name="list" size={14} /> Очередь
                <em>{room.queue.length}</em>
              </button>
            </div>
            {/* обе вкладки держим смонтированными: не теряются прокрутка и недописанное сообщение */}
            <div className="feed-space">
            <div className="feed-body" inert={tab !== 'chat'}>
              <Chat
                chat={prefs.visits ? chat : chat.filter((m) => !m.visit)}
                you={you}
                me={me}
                known={known.current}
                users={room.users}
                mention={mention}
                onOpen={openUser}
                canControl={canControl}
                size={prefs.text}
                on={tab === 'chat'}
                submit={submit}
                notify={notify}
                online={online}
              />
            </div>
            <div className="feed-body" inert={tab !== 'queue'}>
              <Queue queue={room.queue} player={room.player} users={room.users} me={me?.who} dur={dur} serverNow={serverNow} canControl={canControl} send={send} />
            </div>
            <Warp tab={tab} />
            </div>
          </section>
          </div>
          {view === 'me' && me && (
            <Sheet title="Мой профиль" onClose={close}>
              <ProfileEditor
                value={profile}
                color={profile.color ?? me.color}
                role={<p className="me-facts"><RoleChip user={me} /> {facts(me)}</p>}
                onChange={change}
                notify={notify}
              />
            </Sheet>
          )}
          {view === 'settings' && (
            <Sheet title="Настройки" onClose={close}>
              <Settings room={room} leader={myRole === 'leader'} creator={!!me?.creator} send={send} />
            </Sheet>
          )}
          {(view === 'people' || who) && (
            <Sheet
              title={who ? 'Профиль' : `На диване · ${users.length}`}
              page={who ? who.who : 'people'}
              back={who && typeof view === 'object' && view?.back ? () => setView('people') : undefined}
              onClose={close}
            >
              {who ? (
                <Person
                  key={who.who}
                  user={who}
                  myRole={myRole}
                  send={send}
                  onDone={close}
                  onMention={() => {
                    close();
                    setTab('chat');
                    setMention({ name: who.name });
                  }}
                />
              ) : (
                <People users={users} me={me} onPick={(u) => openUser(u, true)} />
              )}
            </Sheet>
          )}
        </aside>
      </div>

      {createPortal(
        <div ref={toastEl} popover="manual" className={toastOn ? 'toast px px-raised is-on' : 'toast px px-raised'} role="status" aria-live="polite">
          {toast?.text}
        </div>,
        document.body,
      )}
    </div>
    </>
  );
}
