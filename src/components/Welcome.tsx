import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AVATARS, randomAvatar, useNextName, type Profile } from '../lib/profile.ts';
import { randomName } from '../lib/util.ts';
import { Avatar } from './Avatar.tsx';
import { Icon } from './Icon.tsx';

const CAST = Object.keys(AVATARS);

/** Первый вход: кот и ник. Всё уже подобрано случайно — можно сразу нажать «Войти». */
export function Welcome({ onDone }: { onDone: (p: Profile) => void }) {
  const [p, setP] = useState(() => ({ name: randomName(), avatar: randomAvatar(), status: '' }));
  const nextName = useNextName(p.avatar, p.name);
  const turn = (by: number) => {
    const avatar = CAST[(CAST.indexOf(p.avatar) + by + CAST.length) % CAST.length];
    setP({ ...p, avatar });
  };
  // в портал: у .page есть transform, и position: fixed внутри неё считался бы от страницы, а не от окна
  return createPortal(
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="nm-h">
      <form
        className="modal-box welcome px px-raised"
        onSubmit={(e) => {
          e.preventDefault();
          const name = p.name.trim().slice(0, 24);
          if (name) onDone({ ...p, name });
        }}
      >
        <h2 id="nm-h">Кто садится на диван?</h2>
        <p>Аватар и ник увидят остальные в комнате. Потом всё можно поменять.</p>
        <div className="welcome-cast">
          <button type="button" className="tool" onClick={() => turn(-1)} aria-label="Предыдущий герой">
            <Icon name="back" />
          </button>
          <span className="me-ava" aria-live="polite">
            <span key={p.avatar} role="img" aria-label={AVATARS[p.avatar].alt}>
              <Avatar name={p.name} avatar={p.avatar} size={96} />
            </span>
          </span>
          <button type="button" className="tool is-next" onClick={() => turn(1)} aria-label="Следующий герой">
            <Icon name="back" />
          </button>
        </div>
        <div className="q-field px px-well">
          <Icon name="user" />
          <input autoFocus value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} maxLength={24} aria-label="Ник" />
          <button type="button" className="tool" onClick={() => setP({ ...p, name: nextName() })} aria-label="Случайный ник" title="Случайный ник">
            <Icon name="dice" />
          </button>
        </div>
        <button className="btn btn-primary" disabled={!p.name.trim()}>
          Войти <Icon name="arrow" size={14} />
        </button>
      </form>
    </div>,
    document.body,
  );
}
