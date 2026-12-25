import { useEffect, useRef, useState } from 'react';
import { go, link } from '../router.ts';
import { clientId, createRoom, roomFromInput, thumb } from '../lib/util.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Icon } from '../components/Icon.tsx';
import { DivanScene } from '../components/DivanScene.tsx';
import { Saturn } from '../components/Saturn.tsx';
import { ScatterWord } from '../components/ScatterWord.tsx';
import type { Role } from '../lib/room.ts';
import type { Presence } from '../components/HeaderStatus.tsx';

interface ListedRoom {
  id: string;
  title: string;
  users: { name: string; color: string; role: Role; avatar?: string }[];
  live?: boolean;
  videoId: string | null;
  video: string;
  author: string;
  playing: boolean;
  queue: number;
}

/** «Аня, Боря и ещё 3» */
function names(users: ListedRoom['users']) {
  const shown = users.slice(0, 3).map((u) => u.name);
  const rest = users.length - shown.length;
  return shown.join(', ') + (rest > 0 ? ` и ещё ${rest}` : '');
}

function RoomCard({ r }: { r: ListedRoom }) {
  return (
    <a href={`/r/${r.id}`} onClick={link} className={r.playing ? 'rc card rv is-live' : 'rc card rv'}>
      {/* размытая обложка под карточкой: каждая комната светится цветами своего видео */}
      {r.videoId && <img className="rc-glow" src={thumb(r.videoId)} alt="" aria-hidden="true" loading="lazy" />}
      <div className="rc-shot">
        {r.videoId ? <img src={thumb(r.videoId)} alt="" loading="lazy" width={320} height={180} /> : <pre className="rc-tv" aria-hidden="true">{' /\\_/\\\n( -.- ) zZ\n > ^ <'}</pre>}
        {/* без видео плашка не нужна: на экране спит котик */}
        {r.videoId && (
          <span className="rc-state">
            {r.playing ? <><span className="q-wave is-playing" aria-hidden="true"><i /><i /><i /><i /></span> {r.live ? 'LIVE' : 'смотрят'}</> : 'пауза'}
          </span>
        )}
        {r.queue > 0 && <span className="rc-queue">+{r.queue} в очереди</span>}
        <span className="rc-go" aria-hidden="true"><Icon name="play" size={22} /></span>
      </div>
      <div className="rc-body">
        <b className="rc-video" title={r.video}>
          {r.video || 'Ждут, кто включит видео'}
        </b>
        {r.author && <small className="rc-author">{r.author}</small>}
        <div className="rc-foot">
          <span className="rc-faces" aria-hidden="true">
            {r.users.slice(0, 5).map((u, i) => (
              <Avatar key={i} name={u.name} color={u.color} avatar={u.avatar} />
            ))}
          </span>
          <span className="rc-people">
            <span className="sr-only">В комнате: </span>
            {names(r.users)}
          </span>
        </div>
        <span className="rc-name">
          <span>{r.title || 'Комната'}</span> <em>/r/{r.id}</em>
        </span>
      </div>
    </a>
  );
}

export function Home({ onPresence }: { onPresence: (data: Presence | null) => void }) {
  const [code, setCode] = useState('');
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [updated, setUpdated] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [rooms, setRooms] = useState<ListedRoom[] | null>(null);
  const room = roomFromInput(code);
  const bad = code.trim() !== '' && !room;

  // список комнат обновляется раз в 5 секунд, пока вкладка видна
  useEffect(() => {
    let dead = false;
    let loading = false;
    const load = async () => {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const r = await fetch('/api/rooms', { headers: { 'X-Client-Id': clientId() }, signal: AbortSignal.timeout(8000) });
        const d = r.ok && await r.json();
        if (!Array.isArray(d?.rooms)) throw Error();
        if (dead) return;
        setRooms(d.rooms);
        onPresence({ online: d.online, active: d.active });
        setUpdated(new Date().toLocaleTimeString('ru-RU'));
        setFailed(false);
      } catch {
        if (!dead) {
          setFailed(true);
          onPresence(null);
        }
      } finally {
        loading = false;
      }
    };
    load();
    const id = setInterval(load, 5000);
    document.addEventListener('visibilitychange', load);
    return () => {
      dead = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', load);
    };
  }, [refresh, onPresence]);

  // пока комнаты за краем экрана, их анимации стоят: иначе браузер считал бы их каждый кадр впустую
  const roomsEl = useRef<HTMLElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => roomsEl.current?.toggleAttribute('data-near', e.isIntersecting), { rootMargin: '-8px' });
    io.observe(roomsEl.current!);
    return () => io.disconnect();
  }, []);

  const create = async () => {
    setBusy(true);
    setErr('');
    try {
      go(await createRoom(true), { created: true });
    } catch (error) {
      setBusy(false);
      setErr(error instanceof Error && error.name === 'Error' ? error.message : 'Сервер не отвечает. Попробуй ещё раз.');
    }
  };

  return (
    <div className="home">
      <div className="wrap">
      <section className="hero">
        <div className="hero-text">
          <h1 className="hero-h">
            Смотрим YouTube
            <br />
            <ScatterWord text="вместе" />
            <i className="caret" aria-hidden="true" />
          </h1>

          <div className="hero-cta">
            <button className="btn btn-primary" onClick={create} disabled={busy}>
              <Icon name="plus" /> {busy ? 'Создаём…' : 'Создать комнату'}
            </button>
            <form
              className="join"
              onSubmit={(e) => {
                e.preventDefault();
                if (room) go(`/r/${room}`);
              }}
            >
              <label className="q-field px px-well">
                <Icon name="link" />
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Код или ссылка комнаты" aria-label="Код или ссылка комнаты" aria-invalid={bad} />
              </label>
              <button className="btn btn-ghost btn-sm" disabled={!room}>
                Войти <Icon name="arrow" size={14} />
              </button>
            </form>
          </div>
          {err && (
            <p className="home-err" role="alert">
              {err}
            </p>
          )}
        </div>
        <Saturn />
        <a
          href="#rooms"
          className="label home-more"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' });
          }}
        >
          Комнаты{rooms && rooms.length > 0 ? ` · ${rooms.length}` : ''} <Icon name="arrow" size={14} />
        </a>
      </section>

      <section ref={roomsEl} id="rooms" className="rooms" aria-labelledby="rooms-h">
        <h2 id="rooms-h" className="rooms-h">
          Комнаты{' '}{rooms && rooms.length > 0 && <span className="chip">{rooms.length}</span>}
        </h2>
        {failed && <div className="rooms-failed" role="alert">
          Не удалось обновить комнаты.{updated && ' Последнее обновление в ' + updated}
          <button className="btn btn-sm btn-ghost" onClick={() => setRefresh(n => n + 1)}>Повторить</button>
        </div>}
        {failed && !rooms?.length ? null : rooms === null ? (
          <div className="rooms-grid" aria-label="Загружаем комнаты" role="status">
            {[0, 1, 2, 3].map((i) => <span key={i} className="rc-wait" style={{ animationDelay: `${i * 0.14}s` }} />)}
          </div>
        ) : rooms.length === 0 ? (
          <p className="rooms-none">Сейчас никто не смотрит. Создай комнату и пригласи друзей.</p>
        ) : (
          <div className="rooms-grid">
            {rooms.map((r) => (
              <RoomCard key={r.id} r={r} />
            ))}
          </div>
        )}
      </section>
      <p className="home-about">
        Совместный просмотр ютуба с друзьями онлайн, даже на расстоянии. Комната открывается по ссылке, пауза и перемотка — у всех сразу, есть общая очередь и чат. Бесплатно, прямо в браузере, без регистрации.
      </p>
      </div>
      <DivanScene rooms={rooms?.length ?? 0} />
    </div>
  );
}
