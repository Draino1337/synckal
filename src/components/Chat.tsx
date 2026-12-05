import { useEffect, useRef, useState } from 'react';
import type { ChatMsg } from '../lib/room.ts';
import { findYoutube, thumb } from '../lib/util.ts';
import { Icon } from './Icon.tsx';

interface Props {
  chat: ChatMsg[];
  you: string | null;
  canControl: boolean;
  on: boolean; // вкладка чата открыта: пока она скрыта, прокрутить список нельзя — догоняем при открытии
  send: (m: Record<string, unknown>) => void;
}

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const GROUP_MS = 5 * 60_000; // сообщения одного человека подряд в пределах 5 минут — под одной шапкой

/** текст с кликабельными ссылками */
function Text({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

export function Chat({ chat, you, canControl, on, send }: Props) {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // прокручен ли чат до конца — тогда новые сообщения его прокручивают

  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat, on]);

  return (
    <div className="chat">
      <div
        className="chat-list"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {chat.length === 0 && (
          <div className="feed-empty">
            <pre aria-hidden="true">{' /\\_/\\\n( -.- )\n > ^ <'}</pre>
            <p>Здесь пока тихо. Напиши что-нибудь!</p>
          </div>
        )}
        {chat.map((m, i) => {
          if (m.play)
            return (
              <div key={m.id} className="msg-play px px-well">
                <img src={thumb(m.play.vid)} alt="" width={64} height={36} loading="lazy" />
                <span>
                  <b title={m.play.title}>{m.play.title}</b>
                  <small>
                    {m.play.by} включает · {hhmm(m.ts)}
                  </small>
                </span>
              </div>
            );
          if (m.sys)
            return (
              <p key={m.id} className="msg-sys">
                <span>
                  {m.text} · {hhmm(m.ts)}
                </span>
              </p>
            );
          const prev = chat[i - 1];
          const head = !prev || prev.sys || prev.uid !== m.uid || m.ts - prev.ts > GROUP_MS;
          const me = m.uid === you;
          const yt = canControl ? findYoutube(m.text) : null;
          return (
            <div key={m.id} className={'msg' + (me ? ' is-me' : '') + (head ? ' is-head' : '')}>
              {head &&
                (me ? (
                  <div className="msg-head">
                    <time>ты · {hhmm(m.ts)}</time>
                  </div>
                ) : (
                  <div className="msg-head">
                    <i className="msg-ava" style={{ background: m.color }} aria-hidden="true">
                      {[...(m.name ?? '?')][0].toUpperCase()}
                    </i>
                    <b style={{ color: m.color }}>{m.name}</b>
                    <time>{hhmm(m.ts)}</time>
                  </div>
                ))}
              <p className="msg-text">
                <Text text={m.text} />
                {yt && (
                  <button className="msg-add" onClick={() => send({ t: 'add', url: yt, mode: 'end' })} title="Добавить в очередь">
                    <Icon name="plus" size={12} /> в очередь
                  </button>
                )}
              </p>
            </div>
          );
        })}
      </div>
      <form
        className="chat-form q-field px px-well"
        onSubmit={(e) => {
          e.preventDefault();
          const t = text.trim();
          if (!t) return;
          send({ t: 'chat', text: t });
          setText('');
          stick.current = true;
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Сообщение…" maxLength={500} aria-label="Сообщение в чат" />
        <button className="chat-send" type="submit" aria-label="Отправить" disabled={!text.trim()}>
          <Icon name="arrow" size={14} />
        </button>
      </form>
    </div>
  );
}
