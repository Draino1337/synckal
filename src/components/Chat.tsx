import { useEffect, useRef, useState } from 'react';
import type { ChatMsg, Submit } from '../lib/room.ts';
import { findYoutube, thumb } from '../lib/util.ts';
import { Icon } from './Icon.tsx';

interface Props {
  chat: ChatMsg[];
  you: string | null;
  canControl: boolean;
  on: boolean; // вкладка чата открыта: пока она скрыта, прокрутить список нельзя — догоняем при открытии
  submit: Submit;
  notify: (text: string) => void;
  online: boolean;
}

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const GROUP_MS = 5 * 60_000; // сообщения одного человека подряд в пределах 5 минут — под одной шапкой
const EMOJI = [...'😀😂🤣😊😍🥰😘😎🤔😏🙄😬😴😭😱😡🤯🥳🤡💀👍👎👏🙌🙏👀🔥💯✨🎉🍿🎬'];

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

export function Chat({ chat, you, canControl, on, submit, notify, online }: Props) {
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // прокручен ли чат до конца — тогда новые сообщения его прокручивают
  const [emo, setEmo] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sentAt = useRef(0); // при частых нажатиях оставляем текст в поле до следующей отправки

  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat, on]);

  useEffect(() => {
    if (!emo) return;
    const away = (e: PointerEvent) => !form.current?.contains(e.target as Node) && setEmo(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setEmo(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [emo]);

  /** смайлик — туда, где стоит курсор; панель не закрываем, чтобы можно было набрать несколько */
  const addEmoji = (e: string) => {
    const el = input.current;
    if (!el || text.length + e.length > 500) return;
    const a = el.selectionStart ?? text.length;
    const b = el.selectionEnd ?? text.length;
    setText(text.slice(0, a) + e + text.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + e.length, a + e.length);
    });
  };

  // подряд идущие «добавляет в очередь» одного человека — одной строкой, названия во всплывающей подсказке
  const rows: (ChatMsg & { titles?: string[] })[] = [];
  for (const m of chat) {
    const last = rows[rows.length - 1];
    if (m.add && last?.add?.uid === m.add.uid) rows[rows.length - 1] = { ...m, titles: [...(last.titles ?? [last.add.title]), m.add.title] };
    else rows.push(m);
  }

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
        {rows.map((m, i) => {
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
                <span title={m.titles?.join('\n')}>
                  {m.titles ? `${m.add!.by} добавляет ${m.titles.length} видео` : m.text} · {hhmm(m.ts)}
                </span>
              </p>
            );
          const prev = rows[i - 1];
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
                  <button className="msg-add" onClick={() => submit({ t: 'add', url: yt, mode: 'end' }).then(error => error && notify(error))} title="Добавить в очередь">
                    <Icon name="plus" size={12} /> в очередь
                  </button>
                )}
              </p>
            </div>
          );
        })}
        {/* одни «заходит в комнату» — тоже тишина: кот занимает место под ними */}
        {chat.every((m) => m.sys && !m.play) && (
          <div className="feed-empty">
            <pre aria-hidden="true">{' /\\_/\\\n( -.- )\n > ^ <'}</pre>
            <p>Здесь пока тихо. Напиши что-нибудь!</p>
          </div>
        )}
      </div>
      <form
        ref={form}
        className="chat-form q-field px px-well"
        onSubmit={async (e) => {
          e.preventDefault();
          const t = text.trim();
          if (!t || sending || !online || Date.now() - sentAt.current < 500) return;
          sentAt.current = Date.now();
          setSending(true);
          const error = await submit({ t: 'chat', text: t });
          setSending(false);
          if (error) return notify(error);
          setText(current => current === text ? '' : current);
          setEmo(false);
          stick.current = true;
        }}
      >
        {(!online || sending) && <small role="status">{online ? 'Отправка…' : 'Нет связи'}</small>}
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Сообщение…" maxLength={500} aria-label="Сообщение в чат" />
        <button
          className={emo ? 'chat-emo-btn is-open' : 'chat-emo-btn'}
          type="button"
          onClick={() => setEmo((v) => !v)}
          aria-label="Смайлики"
          aria-expanded={emo}
          title="Смайлики"
        >
          <Icon name="smile" size={16} />
        </button>
        {emo && (
          <div className="chat-emo px px-raised" role="group" aria-label="Смайлики">
            {EMOJI.map((e) => (
              // mousedown не забирает фокус у поля — на телефоне клавиатура не прячется
              <button key={e} type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => addEmoji(e)} aria-label={e}>
                {e}
              </button>
            ))}
          </div>
        )}
        <button className="chat-send" type="submit" aria-label="Отправить" disabled={!text.trim() || sending || !online}>
          <Icon name="arrow" size={14} />
        </button>
      </form>
    </div>
  );
}
