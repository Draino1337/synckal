import { useEffect, useState, type CSSProperties } from 'react';
import type { Role, User } from '../lib/room.ts';
import { Avatar } from './Avatar.tsx';
import { Icon } from './Icon.tsx';

const ROLE: Record<Role, string> = { leader: 'Ведущий', mod: 'Модератор', user: 'Зритель' };
const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function RoleChip({ user }: { user: User }) {
  return (
    <span className={`role is-${user.role}`}>
      <Icon name={user.role === 'leader' ? 'crown' : user.role === 'mod' ? 'star' : 'user'} size={12} /> {ROLE[user.role]}
    </span>
  );
}

/** «Здесь с 01:48 · добавлено видео: 3» */
export const facts = (u: User) => `Здесь с ${hhmm(u.since)} · добавлено видео: ${u.added}`;

/** Все, кто в комнате: на диван помещаются шестеро. */
export function People({ users, me, onPick }: { users: User[]; me?: User; onPick: (u: User) => void }) {
  return (
    <ul className="people">
      {users.map((u) => (
        <li key={u.who}>
          <button type="button" onClick={() => onPick(u)}>
            <Avatar {...u} size={40} />
            <span>
              <b>
                {u.name}
                {u === me && <em> (ты)</em>}
              </b>
              <small>{u.status || ROLE[u.role]}</small>
            </span>
            {u.role !== 'user' && <Icon name={u.role === 'leader' ? 'crown' : 'star'} size={14} className={u.role === 'leader' ? 'is-lead' : undefined} />}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Карточка участника. Действия с ним видят ведущий и модераторы. */
export function Person({ user, myRole, onMention, send, onDone }: {
  user: User;
  myRole: Role;
  onMention: () => void;
  send: (m: Record<string, unknown>) => void;
  onDone: () => void;
}) {
  const leader = myRole === 'leader';
  // передать корону и выгнать — вторым нажатием; вопрос сам исчезает
  const [sure, setSure] = useState<'crown' | 'kick' | null>(null);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(null), 4000);
    return () => clearTimeout(t);
  }, [sure]);

  return (
    <>
      <div className="who" style={{ '--ava': user.color } as CSSProperties}>
        <span className="me-ava">
          <Avatar {...user} size={96} />
        </span>
        <h3>{user.name}</h3>
        <RoleChip user={user} />
        {user.status && <p>{user.status}</p>}
        <small>{facts(user)}</small>
      </div>
      <div className="acts">
        <button type="button" onClick={onMention}>
          <Icon name="chat" /> Обратиться в чате
        </button>
        {leader && (
          <button type="button" onClick={() => send({ t: 'promote', uid: user.id, role: user.role === 'mod' ? 'user' : 'mod' })}>
            <Icon name="star" /> {user.role === 'mod' ? 'Снять модератора' : 'Сделать модератором'}
          </button>
        )}
        {leader && (
          <button
            type="button"
            className={sure === 'crown' ? 'is-sure' : undefined}
            onClick={() => {
              if (sure !== 'crown') return setSure('crown');
              send({ t: 'promote', uid: user.id, role: 'leader' });
              setSure(null);
            }}
          >
            <Icon name="crown" /> {sure === 'crown' ? 'Точно передать? Нажми ещё раз' : 'Передать корону'}
          </button>
        )}
        {(leader || (myRole === 'mod' && user.role === 'user')) && (
          <button
            type="button"
            className={sure === 'kick' ? 'is-bad is-sure' : 'is-bad'}
            onClick={() => {
              if (sure !== 'kick') return setSure('kick');
              send({ t: 'kick', uid: user.id });
              onDone();
            }}
          >
            <Icon name="x" /> {sure === 'kick' ? 'Точно выгнать? Нажми ещё раз' : 'Выгнать'}
          </button>
        )}
      </div>
    </>
  );
}
