import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatMsg, Submit, User } from '../lib/room.ts';
import { findYoutube, thumb } from '../lib/util.ts';
import { Avatar } from './Avatar.tsx';
import { Icon } from './Icon.tsx';

interface Props {
  chat: ChatMsg[];
  you: string | null;
  me?: User;
  known: Map<string, User>; // все, кого видели в этой комнате, — по User.who
  users: User[]; // кто сейчас внутри: только у них открывается профиль
  mention: { name: string } | null; // «обратиться в чате» из карточки участника
  onOpen: (u: User) => void;
  canControl: boolean;
  size: string; // размер текста: сменился — снова прокручиваем в конец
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

/** ник отдельным словом: «Ви» не находится в «видео» */
const calls = (text: string, name?: string) =>
  !!name && new RegExp(`(^|[^\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text);

export function Chat({ chat, you, me, known, users, mention, onOpen, canControl, size, on, submit, notify, online }: Props) {
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // прокручен ли чат до конца — тогда новые сообщения его прокручивают
  const [emo, setEmo] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sentAt = useRef(0); // при частых нажатиях оставляем текст в поле до следующей отправки

  // до отрисовки: иначе браузер успеет сообщить о прокрутке, и чат решит, что его отлистали вверх
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat, on, size]);

  useEffect(() => {
    if (!on) setEmo(false);
  }, [on]);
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

  useEffect(() => {
    if (!mention) return;
    setText((t) => (t.trim() ? `${t.trimEnd()} ${mention.name}, ` : `${mention.name}, `).slice(0, 500));
    // после закрытия карточки фокус возвращается на открывшую её кнопку — забираем его следом
    // Страницу двигаем сами, по неподвижной панели: поле в этот миг ещё летит из космоса
    const frame = requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true });
      input.current?.closest('.feed')?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [mention]);

  /** Вставляем смайлик в позицию курсора, сохраняя черновик. */
  const insertText = (e: string) => {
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
              <p key={m.id} className={m.visit ? 'msg-sys is-visit' : 'msg-sys'}>
                <span title={m.titles?.join('\n')}>
                  {m.visit && <Avatar {...(known.get(m.visit.who) ?? m.visit)} size={16} />}
                  {m.titles ? `${m.add!.by} добавляет ${m.titles.length} видео` : m.text} · {hhmm(m.ts)}
                </span>
              </p>
            );
          const prev = rows[i - 1];
          const head = !prev || prev.sys || prev.uid !== m.uid || m.ts - prev.ts > GROUP_MS;
          const mine = m.uid === you;
          // герой и ник — нынешние, даже у старых сообщений
          const author = (m.who && known.get(m.who)) || { name: m.name ?? '?', color: m.color ?? '#b8a7f0', avatar: m.avatar };
          const big = /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f){1,12}$/u.test(m.text); // одни смайлики — крупно, без плашки
          const here = users.find((u) => u.who === m.who);
          const yt = canControl ? findYoutube(m.text) : null;
          return (
            <div key={m.id} className={'msg' + (mine ? ' is-me' : calls(m.text, me?.name) ? ' is-ping' : '') + (head ? ' is-head' : '')}>
              {head &&
                (mine ? (
                  <div className="msg-head">
                    <time>ты · {hhmm(m.ts)}</time>
                  </div>
                ) : (
                  <div className="msg-head">
                    <button type="button" className="msg-who" disabled={!here} onClick={() => here && onOpen(here)} title={here && 'Открыть профиль'}>
                      <Avatar {...author} />
                      <b style={{ color: author.color }}>{author.name}</b>
                    </button>
                    <time>{hhmm(m.ts)}</time>
                  </div>
                ))}
              <p className={big ? 'msg-text is-big' : 'msg-text'}>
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
        {me && (
          <button type="button" className="chat-me" onClick={() => onOpen(me)} aria-label="Сменить героя или ник" title="Мой профиль">
            <Avatar {...me} />
          </button>
        )}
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
              <button key={e} type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => insertText(e)} aria-label={e}>
                {e}
              </button>
            ))}
          </div>
        )}
        <button className="chat-send" type="submit" aria-label="Отправить" disabled={!text.trim() || sending || !online}>
          <Icon name="arrow" size={17} />
        </button>
      </form>
    </div>
  );
}
