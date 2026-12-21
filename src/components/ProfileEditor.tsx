import { useState, type ReactNode } from 'react';
import { AVATARS, avatarUrl, COLORS, isPicture, nextName, pictureFrom, randomAvatar, randomColor, type Profile } from '../lib/profile.ts';
import { store } from '../lib/util.ts';
import { Avatar } from './Avatar.tsx';
import { Field } from './Field.tsx';
import { Icon } from './Icon.tsx';

const MOODS = ['🍿 жую попкорн', '☕ за чаем', '⏰ отошёл', '🔇 без звука', '😴 засыпаю'];

export function Swatches({ value, onChange }: { value?: string; onChange: (color: string) => void }) {
  return (
    <fieldset className="swatches">
      <legend className="label">Цвет</legend>
      {COLORS.map((c, i) => (
        <label key={c} style={{ background: c }}>
          <input type="radio" name="color" checked={c === value} onChange={() => onChange(c)} aria-label={`Цвет ${i + 1}`} />
        </label>
      ))}
    </fieldset>
  );
}

/** Свой профиль. Герой и цвет меняются сразу, у всех на глазах; ник и статус — когда закончил печатать. */
export function ProfileEditor({ value, color, role, onChange, notify }: {
  value: Profile;
  color: string; // цвет, который сейчас видят остальные: свой ещё мог быть не выбран
  role: ReactNode;
  onChange: (patch: Partial<Profile>) => void;
  notify: (text: string) => void;
}) {
  // последняя своя картинка остаётся в наборе, даже если выбран герой
  const [picture, setPicture] = useState(() => (isPicture(value.avatar) ? value.avatar : store.get('picture')));
  const upload = async (file?: File) => {
    if (!file) return;
    try {
      const made = await pictureFrom(file);
      store.set('picture', made);
      setPicture(made);
      onChange({ avatar: made });
    } catch {
      notify('Не получилось открыть картинку. Попробуй PNG или JPG');
    }
  };

  return (
    <>
      <div className="me-hero" style={{ '--ava': color } as React.CSSProperties}>
        <span key={value.avatar + color} className="me-ava">
          <Avatar name={value.name} avatar={value.avatar} color={color} size={96} />
        </span>
        <div className="me-main">
          <Field label="Ник" value={value.name} max={24} required onSave={(name) => onChange({ name })}>
            <button type="button" className="tool" onClick={() => onChange({ name: nextName(value.avatar, value.name) })} aria-label="Случайный ник" title="Случайный ник">
              <Icon name="dice" />
            </button>
          </Field>
          {role}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ avatar: randomAvatar(value.avatar), color: randomColor(color) })}>
            <Icon name="shuffle" size={14} /> Случайный образ
          </button>
        </div>
      </div>

      <fieldset className="cast">
        <legend className="label">Герой</legend>
        {Object.entries(AVATARS).map(([id, { kind, names }]) => (
          <label key={id} title={`${names[0]} · ${kind}`}>
            <input type="radio" name="avatar" checked={value.avatar === id} onChange={() => onChange({ avatar: id })} aria-label={`${names[0]}, ${kind}`} />
            <img src={avatarUrl(id, color)!} alt="" draggable={false} />
          </label>
        ))}
        {isPicture(picture ?? undefined) && (
          <label title="Своя картинка">
            <input type="radio" name="avatar" checked={value.avatar === picture} onChange={() => onChange({ avatar: picture! })} aria-label="Своя картинка" />
            <img className="is-pic" src={avatarUrl(picture!, color)!} alt="" draggable={false} />
          </label>
        )}
        <label className="cast-own" title="Любая фотография превратится в пиксельную картинку">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = ''; // тот же файл можно выбрать ещё раз
            }}
          />
          <Icon name="image" />
          {picture ? 'Другая картинка' : 'Своя картинка'}
        </label>
      </fieldset>

      <Swatches value={color} onChange={(c) => onChange({ color: c })} />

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
