import { useEffect, useState } from 'react';
import { expectedPos, type Submit, type PlayerState, type QueueItem, type User } from '../lib/room.ts';
import { findYoutube, fmtTime, thumb } from '../lib/util.ts';
import { Avatar } from './Avatar.tsx';
import { Icon } from './Icon.tsx';

interface AddProps {
  canControl: boolean;
  submit: Submit;
  notify: (text: string) => void;
  online: boolean;
  item: string | null; // что-то включено — есть что пропускать
  send: (m: Record<string, unknown>) => void;
}

/** Поле для ссылки над плеером: в очередь (ничего не играет — сразу включится) и «Скип» текущего видео. */
export function QueueAdd({ canControl, item, send, submit, notify, online }: AddProps) {
  const [sending, setSending] = useState(false);
  const [url, setUrl] = useState('');
  const [bad, setBad] = useState(false); // ссылка не похожа на YouTube — поле не очищаем

  const add = async () => {
    const v = url.trim();
    if (!v || sending || !online || !canControl) return;
    if (/\s/.test(v)) return setBad(true);
    if (!/^[\w-]{11}$/.test(v) && !findYoutube(v)) return setBad(true);
    setSending(true);
    const error = await submit({ t: 'add', url: v, mode: 'end' });
    setSending(false);
    if (error) return notify(error);
    setUrl(current => current === url ? '' : current);
  };

  return (
    <form
      className="q-add"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <label className={bad ? 'q-field px px-well is-bad' : 'q-field px px-well'}>
        <Icon name="link" />
        <input
          id="add-url"
          value={url}
          onChange={(e) => (setUrl(e.target.value), setBad(false))}
          placeholder={canControl ? 'Видео или стрим YouTube' : 'Добавлять видео могут ведущий и модераторы'}
          disabled={!canControl}
          aria-label="Ссылка на видео YouTube"
          aria-invalid={bad}
          title={bad ? 'Нужна ссылка вида youtube.com/watch?v=… или youtu.be/…' : undefined}
        />
        {bad && <span className="q-bad">не YouTube</span>}
      </label>
      {/* гостю без прав кнопки ни к чему: подсказка в поле уже говорит, кто может добавлять */}
      {canControl && (
        <div className="q-modes">
          <button type="submit" className="btn btn-primary btn-sm" disabled={!online || sending || !canControl || !url.trim()}>
            <Icon name="plus" /> {sending ? 'Добавляю…' : 'В очередь'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!item || !online} onClick={() => send({ t: 'skip', item })} title="Следующее видео">
            <Icon name="skip" /> Скип
          </button>
        </div>
      )}
    </form>
  );
}

interface Props {
  queue: QueueItem[];
  player: PlayerState;
  users: User[];
  me?: string; // мой User.who — свои видео подписаны «ты»
  dur: number; // длина текущего видео из плеера, 0 — пока неизвестна
  serverNow: () => number;
  canControl: boolean;
  send: (m: Record<string, unknown>) => void;
}

/** Что играет сейчас: обложка, время и полоска; пока видео идёт, обновляется раз в секунду. */
function NowCard({ player, dur, serverNow }: Pick<Props, 'player' | 'dur' | 'serverNow'>) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!player.playing || player.live) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [player.playing, player.live]);
  const pos = Math.min(expectedPos(player, serverNow()), dur || Infinity);
  return (
    <div className="q-now px px-raised">
      <img src={thumb(player.videoId!)} alt="" width={96} height={54} />
      <div className="q-now-meta">
        <small>
          <span aria-hidden="true" className={player.playing ? 'q-wave is-playing' : 'q-wave'}><i /><i /><i /><i /></span>
          {player.live ? (player.playing ? '● Прямой эфир' : 'Эфир на паузе') : (
            <>{player.playing ? 'сейчас' : 'пауза'} · {fmtTime(pos)}{dur > 0 && ' / ' + fmtTime(dur)}</>
          )}
        </small>
        <b title={player.title}>{player.title}</b>
        <i className="q-now-bar">
          <i style={{ width: player.live ? '100%' : dur ? `${(pos / dur) * 100}%` : 0 }} />
        </i>
      </div>
    </div>
  );
}

/** Очередь с перетаскиванием (вкладка рядом с чатом). */
export function Queue({ queue, player, users, me, dur, serverNow, canControl, send }: Props) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // «Очистить» спрашивает подтверждение вторым нажатием; через 3 с вопрос сам исчезает
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(t);
  }, [sure]);

  return (
    <div className="q">
      {player.videoId && <NowCard player={player} dur={dur} serverNow={serverNow} />}

      {queue.length === 0 ? (
        <div className="feed-empty">
          <h3>Очередь пуста</h3>
        </div>
      ) : (
        <>
        <span className="q-label">далее</span>
        <ol className="q-list" onDragLeave={() => setOver(null)}>
          {queue.map((it, i) => {
            const by = it.who ? users.find((u) => u.who === it.who) : undefined;
            return (
            <li
              key={it.id}
              className={'q-item' + (drag === it.id ? ' is-drag' : '') + (over === i && drag !== it.id ? ' is-over' : '')}
              draggable={canControl}
              onDragStart={(e) => {
                setDrag(it.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => {
                setDrag(null);
                setOver(null);
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                setOver(i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag && drag !== it.id) send({ t: 'move', id: drag, to: i });
                setDrag(null);
                setOver(null);
              }}
            >
              <span className="q-n">{String(i + 1).padStart(2, '0')}</span>
              {canControl ? (
                <button className="q-thumb" onClick={() => send({ t: 'playItem', id: it.id })} title="Включить сейчас" aria-label={'Включить сейчас: ' + it.title}>
                  <img src={thumb(it.videoId)} alt="" loading="lazy" width={64} height={36} draggable={false} />
                  <Icon name="play" size={14} />
                </button>
              ) : (
                <span className="q-thumb">
                  <img src={thumb(it.videoId)} alt="" loading="lazy" width={64} height={36} draggable={false} />
                </span>
              )}
              <div className="q-meta">
                <span className="q-title" title={it.author ? `${it.title} — ${it.author}` : it.title}>
                  {it.title}
                </span>
                <small>
                  {by ? <Avatar {...by} size={16} /> : <i className="q-by" style={{ background: it.color }} aria-hidden="true" />}
                  {it.who && it.who === me ? 'ты' : by?.name ?? it.by}
                </small>
              </div>
              {canControl && (
                <div className="q-acts">
                  <button onClick={() => send({ t: 'move', id: it.id, to: 0 })} title="Поставить следующим" aria-label="Поставить следующим" disabled={i === 0}>
                    <Icon name="up" />
                  </button>
                  <button onClick={() => send({ t: 'move', id: it.id, to: i - 1 })} title="Выше" aria-label="Выше" disabled={i === 0}>↑</button>
                  <button onClick={() => send({ t: 'move', id: it.id, to: i + 1 })} title="Ниже" aria-label="Ниже" disabled={i === queue.length - 1}>↓</button>
                  <button onClick={() => send({ t: 'remove', id: it.id })} title="Убрать" aria-label="Убрать из очереди">
                    <Icon name="x" />
                  </button>
                </div>
              )}
            </li>
            );
          })}
        </ol>
        <div className="q-foot">
          <span>
            {queue.length} видео
          </span>
          {canControl && queue.length > 1 && (
            <button className="q-tool" onClick={() => send({ t: 'shuffle' })} title="Перемешать">
              <Icon name="shuffle" size={13} /> перемешать
            </button>
          )}
          {canControl && (
            <button
              className={sure ? 'q-tool is-sure' : 'q-tool'}
              onClick={() => {
                if (!sure) return setSure(true);
                send({ t: 'clear' });
                setSure(false);
              }}
              title="Очистить очередь"
            >
              <Icon name="x" size={13} /> {sure ? 'точно очистить?' : 'очистить'}
            </button>
          )}
        </div>
        </>
      )}
    </div>
  );
}
