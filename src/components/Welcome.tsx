import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AVATARS, nextName, randomAvatar, randomColor, type Profile } from '../lib/profile.ts';
import { Avatar } from './Avatar.tsx';
import { Icon } from './Icon.tsx';
import { Swatches } from './ProfileEditor.tsx';

const CAST = Object.keys(AVATARS);

/** Первый вход: герой, цвет и ник. Всё уже подобрано случайно — можно сразу нажать «Войти». */
export function Welcome({ onDone }: { onDone: (p: Profile) => void }) {
  const [p, setP] = useState(() => {
    const avatar = randomAvatar();
    return { name: AVATARS[avatar].names[0], avatar, color: randomColor(), status: '' };
  });
  const [own, setOwn] = useState(false); // ник уже придумали сами — вместе с героем он больше не меняется
  const turn = (by: number) => {
    const avatar = CAST[(CAST.indexOf(p.avatar) + by + CAST.length) % CAST.length];
    setP({ ...p, avatar, name: own ? p.name : AVATARS[avatar].names[0] });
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
        <p>Героя и ник увидят остальные в комнате. Потом всё можно поменять.</p>
        <div className="welcome-cast" style={{ '--ava': p.color } as React.CSSProperties}>
          <button type="button" className="tool" onClick={() => turn(-1)} aria-label="Предыдущий герой">
            <Icon name="back" />
          </button>
          <figure>
            <span key={p.avatar} className="me-ava">
              <Avatar name={p.name} avatar={p.avatar} color={p.color} size={96} />
            </span>
            <figcaption aria-live="polite">{AVATARS[p.avatar].kind}</figcaption>
          </figure>
          <button type="button" className="tool is-next" onClick={() => turn(1)} aria-label="Следующий герой">
            <Icon name="back" />
          </button>
        </div>
        <Swatches value={p.color} onChange={(color) => setP({ ...p, color })} />
        <label className="q-field px px-well">
          <Icon name="user" />
          <input autoFocus value={p.name} onChange={(e) => (setOwn(true), setP({ ...p, name: e.target.value }))} maxLength={24} aria-label="Ник" />
          <button type="button" className="tool" onClick={() => (setOwn(true), setP({ ...p, name: nextName(p.avatar, p.name) }))} aria-label="Случайный ник" title="Случайный ник">
            <Icon name="dice" />
          </button>
        </label>
        <button className="btn btn-primary" disabled={!p.name.trim()}>
          Войти <Icon name="arrow" size={14} />
        </button>
      </form>
    </div>,
    document.body,
  );
}
