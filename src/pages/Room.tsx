import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRoom } from '../lib/room.ts';
import { createRoom, findYoutube, randomName, store, useInvite } from '../lib/util.ts';
import { go, link } from '../router.ts';
import { Player } from '../components/Player.tsx';
import { Queue, QueueAdd } from '../components/Queue.tsx';
import { Chat } from '../components/Chat.tsx';
import { Users } from '../components/Users.tsx';
import { Icon } from '../components/Icon.tsx';
import { useVideoInfo } from '../lib/videoInfo.ts';
import { Votes } from '../components/Votes.tsx';
import { RoomScene } from '../components/RoomScene.tsx';
import { RoomCat } from '../components/RoomCat.tsx';

function NameModal({ initial, onDone, onCancel }: { initial: string; onDone: (n: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initial);
  // смену ника закрывают Esc и клик мимо окна; первый вход без ника закрыть нельзя
  useEffect(() => {
    if (!onCancel) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onCancel]);
  // в портал: у .page есть transform, и position: fixed внутри неё считался бы от страницы, а не от окна
  return createPortal(
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="nm-h" onPointerDown={(e) => e.target === e.currentTarget && onCancel?.()}>
      <form
        className="modal-box px px-raised"
        onSubmit={(e) => {
          e.preventDefault();
          const n = name.trim().slice(0, 24);
          if (n) onDone(n);
        }}
      >
        <h2 id="nm-h">Как тебя зовут?</h2>
        <p>Ник увидят остальные в комнате. Его можно поменять потом.</p>
        <label className="q-field px px-well">
          <Icon name="user" />
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={24} aria-label="Ник" />
        </label>
        <div className="modal-acts">
          <button className="btn btn-primary" disabled={!name.trim()}>
            Войти <Icon name="arrow" size={14} />
          </button>
          {onCancel && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
              Отмена
            </button>
          )}
        </div>
      </form>
    </div>,
    document.body,
  );
}

export function Room({ id, onPresence }: { id: string; onPresence: (present: boolean) => void }) {
  const [name, setName] = useState<string | null>(() => store.get('name'));
  // Однократный признак создания. При возврате через историю это уже обычный вход.
  const [created] = useState(() => history.state?.created === location.pathname);
  useEffect(() => {
    if (created && history.state?.created === location.pathname) history.replaceState(null, '');
  }, [created]);
  const [renaming, setRenaming] = useState(false);
  const [copied, copy] = useInvite(id);
  const { status, room, chat, you, send, submit, serverNow, toast, notify, pet } = useRoom(id, name);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const online = status === 'open';
  // На главной показываем отлёт только после обычного выхода, без повтора после роспуска.
  const present = !!room && (online || status === 'reconnecting');
  useEffect(() => onPresence(present), [present, onPresence]);
  const info = useVideoInfo(room?.player.videoId ?? null);
  const [toastOn, setToastOn] = useState(false);
  // чат и очередь — вкладки одной панели; пока открыта очередь, считаем непрочитанные сообщения
  const [tab, setTab] = useState<'chat' | 'queue'>('chat');
  const [seenTs, setSeenTs] = useState(0);
  const [dur, setDur] = useState(0); // длина видео — её знает только плеер, нужна карточке «сейчас» в очереди
  // считаем по времени, а не по числу: длинный чат обрезается, и счётчик по количеству замирал на нуле
  const said = chat.filter((m) => !m.sys);
  const lastTs = said[said.length - 1]?.ts ?? 0;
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
      if (document.querySelector('dialog[open]')) return;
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

  useEffect(() => {
    if (!toast) return;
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

  const saveName = (n: string) => {
    store.set('name', n);
    setName(n);
    setRenaming(false);
  };

  if (!name) return <NameModal initial={randomName()} onDone={saveName} />;

  if (status === 'missing') return (
    <div className="wrap lost">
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
      <div className="wrap lost">
        <p className="loading">
          Подключаемся к комнате<i className="caret" />
        </p>
      </div>
      </>
    );

  const me = room.users.find((u) => !!you && u.ids.includes(you));
  const myRole = me?.role ?? 'user';
  const canControl = room.settings.open || myRole !== 'user';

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
            <div className={room.player.videoId ? 'now-row now-glass' : 'now-row'}>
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
                msg={chat.filter((m) => !m.sys).pop()?.id}
              />
            </div>
          </div>
        </div>
        <aside className="room-side">
          <Users room={room} you={you} myRole={myRole} send={send} onRename={() => setRenaming(true)} onInvite={copy} copied={copied} />
          <section className="feed px">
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
            <div className="feed-body" inert={tab !== 'chat'}>
              <Chat chat={chat} you={you} canControl={canControl} on={tab === 'chat'} submit={submit} notify={notify} online={online} />
            </div>
            <div className="feed-body" inert={tab !== 'queue'}>
              <Queue queue={room.queue} player={room.player} users={room.users} me={name} dur={dur} serverNow={serverNow} canControl={canControl} send={send} />
            </div>
          </section>
        </aside>
      </div>

      {/* подсветка — в портал: у .page есть transform, и position: fixed считался бы от страницы, а не от окна */}
      {room.player.videoId && createPortal(<div className="room-glow" aria-hidden="true" />, document.body)}
      {renaming && <NameModal initial={name} onDone={saveName} onCancel={() => setRenaming(false)} />}
      {createPortal(
        <div className={toastOn ? 'toast px px-raised is-on' : 'toast px px-raised'} role="status" aria-live="polite">
          {toast?.text}
        </div>,
        document.body,
      )}
    </div>
    </>
  );
}
