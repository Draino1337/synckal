import type { ReactNode } from 'react';
import { AVATARS, randomAvatar, useNextName, type Profile } from '../lib/profile.ts';
import { spriteUrl } from '../lib/avatars.ts';
import { Avatar } from './Avatar.tsx';
import { Field } from './Field.tsx';
import { Icon } from './Icon.tsx';

const MOODS = ['🍿 жую попкорн', '☕ за чаем', '⏰ отошёл', '🔇 без звука', '😴 засыпаю'];

export function ProfileEditor({ value, role, onChange }: {
  value: Profile;
  role: ReactNode;
  onChange: (patch: Partial<Profile>) => void;
}) {
  const nextName = useNextName(value.avatar, value.name);

  return (
    <>
      <div className="me-hero">
        <span key={value.avatar} className="me-ava">
          <Avatar name={value.name} avatar={value.avatar} size={96} />
        </span>
        <div className="me-main">
          <Field label="Ник" value={value.name} max={24} required onSave={(name) => onChange({ name })}>
            <button type="button" className="tool" onClick={() => onChange({ name: nextName() })} aria-label="Случайный ник" title="Случайный ник">
              <Icon name="dice" />
            </button>
          </Field>
          {role}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ avatar: randomAvatar(value.avatar) })}>
            <Icon name="shuffle" size={14} /> Случайный кот
          </button>
        </div>
      </div>

      <fieldset className="cast">
        <legend className="label">Аватар</legend>
        {Object.entries(AVATARS).map(([id, { alt }]) => (
          <label key={id}>
            <input type="radio" name="avatar" checked={value.avatar === id} onChange={() => onChange({ avatar: id })} aria-label={alt} />
            <img src={spriteUrl(id)!} alt="" draggable={false} />
          </label>
        ))}
      </fieldset>

      <section className="mood">
        <h3 className="label">Статус</h3>
        <Field label="Статус" value={value.status} max={40} placeholder="Что делаешь?" onSave={(status) => onChange({ status })}>
          {value.status && (
            <button type="button" className="tool" onClick={() => onChange({ status: '' })} aria-label="Убрать статус" title="Убрать статус">
              <Icon name="x" size={14} />
            </button>
          )}
        </Field>
        <div className="mood-picks">
          {MOODS.map((m) => (
            <button key={m} type="button" aria-pressed={value.status === m} onClick={() => onChange({ status: value.status === m ? '' : m })}>
              {m}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
