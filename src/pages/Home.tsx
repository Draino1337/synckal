import { useEffect, useMemo, useState } from 'react';
import { go, link } from '../router.ts';
import { createRoom, roomFromInput, thumb } from '../lib/util.ts';
import { Icon } from '../components/Icon.tsx';
import { Den, type Channel } from '../components/Den.tsx';
import { ScatterWord } from '../components/ScatterWord.tsx';
import type { Role } from '../lib/room.ts';

interface ListedRoom {
  id: string;
  title: string;
  users: { name: string; color: string; role: Role }[];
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
    <a href={`/r/${r.id}`} onClick={link} className="rc card hov rv">
      <div className="rc-shot">
        {r.videoId ? <img src={thumb(r.videoId)} alt="" loading="lazy" width={320} height={180} /> : <pre className="rc-tv" aria-hidden="true">{'[ ▶ ]\nпусто'}</pre>}
        {/* без видео плашка не нужна: экран и так пишет «пусто» */}
        {r.videoId && <span className={r.playing ? 'rc-state is-live' : 'rc-state'}>{r.playing ? <><i /> смотрят</> : 'пауза'}</span>}
      </div>
      <div className="rc-body">
        <b className="rc-video" title={r.video}>
          {r.video || 'Ждут, кто включит видео'}
        </b>
        {(r.author || r.queue > 0) && (
          <small className="rc-author">
            {r.author}
            {r.author && r.queue > 0 && ' · '}
            {r.queue > 0 && <span className="rc-queue">+{r.queue} в очереди</span>}
          </small>
        )}
        <div className="rc-foot">
          <span className="rc-faces" aria-hidden="true">
            {r.users.slice(0, 5).map((u, i) => (
              <i key={i} style={{ background: u.color }} title={u.name}>
                {[...u.name][0]?.toUpperCase()}
              </i>
            ))}
          </span>
          <span className="rc-people">
            <span className="sr-only">В комнате: </span>
            {names(r.users)}
          </span>
        </div>
        <span className="rc-name">
          {r.title || 'Комната'} <em>/r/{r.id}</em>
        </span>
      </div>
    </a>
  );
}

export function Home() {
  const [code, setCode] = useState('');
  const [listed, setListed] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [updated, setUpdated] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [rooms, setRooms] = useState<ListedRoom[] | null>(null);
  const room = roomFromInput(code);
  const bad = code.trim() !== '' && !room;
  // комнаты — каналы телевизора в сцене справа
  const channels = useMemo<Channel[] | null>(
    () => rooms?.map((r) => ({ id: r.id, title: r.title, video: r.video, videoId: r.videoId, playing: r.playing, people: r.users.length })) ?? null,
    [rooms],
  );

  // список комнат обновляется раз в 5 секунд, пока вкладка видна
  useEffect(() => {
    let dead = false;
    let loading = false;
    const load = async () => {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const r = await fetch('/api/rooms', { signal: AbortSignal.timeout(8000) });
        const d = r.ok && await r.json();
        if (!Array.isArray(d?.rooms)) throw Error();
        if (dead) return;
        setRooms(d.rooms);
        setUpdated(new Date().toLocaleTimeString('ru-RU'));
        setFailed(false);
      } catch {
        if (!dead) setFailed(true);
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
  }, [refresh]);

  const create = async () => {
    setBusy(true);
    setErr('');
    try {
      go(await createRoom(listed));
    } catch (error) {
      setBusy(false);
      setErr(error instanceof Error && error.name === 'Error' ? error.message : 'Сервер не отвечает. Попробуй ещё раз.');
    }
  };

  return (
    <div className="wrap home">
      <section className="hero">
        <div className="hero-text">
          <h1 className="hero-h">
            Смотрим YouTube
            <br />
            <ScatterWord text="вместе" />
            <i className="caret" aria-hidden="true" />
          </h1>

          <div className="hero-cta">
            <div className="room-create">
              <button className="btn btn-primary" onClick={create} disabled={busy}>
                <Icon name="plus" /> {busy ? 'Создаём…' : 'Создать комнату'}
              </button>
              <select value={listed ? 'public' : 'link'} aria-label="Видимость комнаты" disabled={busy} onChange={e => setListed(e.target.value === 'public')}>
                <option value="public">На главной</option>
                <option value="link">Только по ссылке</option>
              </select>
            </div>
            {!listed && <small className="room-hint">Войти сможет любой, у кого есть ссылка. На главной комнаты не будет.</small>}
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
        <Den channels={channels} />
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

      <section id="rooms" className="rooms" aria-labelledby="rooms-h">
        <h2 id="rooms-h" className="label">
          Комнаты{rooms && rooms.length > 0 ? ` · ${rooms.length}` : ''}
        </h2>
        {failed && <div className="rooms-failed" role="alert">
          Не удалось обновить комнаты.{updated && ' Последнее обновление в ' + updated}
          <button className="btn btn-sm btn-ghost" onClick={() => setRefresh(n => n + 1)}>Повторить</button>
        </div>}
        {failed && !rooms?.length ? null : rooms === null ? (
          <p className="rooms-none">Загружаем…</p>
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
    </div>
  );
}
