import { useEffect, useState, type ReactNode } from 'react';
import type { RoomState } from '../lib/room.ts';
import { setPref, usePrefs, type Prefs } from '../lib/prefs.ts';
import { chime } from '../lib/sound.ts';
import { WINTER } from '../lib/util.ts';
import { Field } from './Field.tsx';
import { Icon } from './Icon.tsx';

function Toggle({ icon, title, hint, checked, onChange }: { icon: string; title: string; hint?: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="tgl">
      <Icon name={icon} />
      <span>
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </label>
  );
}

const SIZES: [Prefs['text'], string][] = [['s', 'Мелкий'], ['m', 'Обычный'], ['l', 'Крупный']];

/** Настройки: комнаты — у ведущего, личные — у каждого. Всё применяется сразу. */
export function Settings({ room, leader, creator, send }: { room: RoomState; leader: boolean; creator: boolean; send: (m: Record<string, unknown>) => void }) {
  const prefs = usePrefs();
  const [sure, setSure] = useState(false); // «Распустить» — вторым нажатием
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);

  return (
    <>
      {leader && (
        <section className="opts">
          <h3 className="label">Комната</h3>
          <Field label="Название комнаты" icon="tv" value={room.settings.title} max={48} placeholder="Название комнаты" onSave={(title) => send({ t: 'settings', title })} />
          <Toggle
            icon="users"
            title="Управлять плеером и очередью могут все"
            hint={room.settings.open ? 'Выключи — останутся ведущий и модераторы' : 'Сейчас только ведущий и модераторы'}
            checked={room.settings.open}
            onChange={(open) => send({ t: 'settings', open })}
          />
          <Toggle
            icon="eye"
            title="Показывать комнату на главной"
            hint={room.settings.listed ? 'Зайти может любой' : 'Зайти можно только по ссылке'}
            checked={room.settings.listed}
            onChange={(listed) => send({ t: 'settings', listed })}
          />
        </section>
      )}

      <section className="opts">
        <h3 className="label">Только у меня</h3>
        <fieldset className="sizes">
          <legend>
            <Icon name="text" /> Текст в чате
          </legend>
          {SIZES.map(([id, label]) => (
            <label key={id} data-size={id} title={label}>
              <input type="radio" name="text" checked={prefs.text === id} onChange={() => setPref('text', id)} aria-label={label} />
              Аа
            </label>
          ))}
        </fieldset>
        <Toggle
          icon="bell"
          title="Звук новых сообщений"
          hint="Тихий сигнал, когда пишут другие"
          checked={prefs.sound}
          onChange={(on) => {
            setPref('sound', on);
            if (on) chime();
          }}
        />
        <Toggle icon="door" title="Показывать, кто зашёл и вышел" checked={prefs.visits} onChange={(on) => setPref('visits', on)} />
        <Toggle icon="light" title="Подсветка вокруг видео" checked={prefs.light} onChange={(on) => setPref('light', on)} />
        {WINTER && <Toggle icon="snow" title="Снег и гирлянда" checked={prefs.festive} onChange={(on) => setPref('festive', on)} />}
      </section>

      {!leader && (
        <p className="opts-note">{room.settings.open ? 'Плеером и очередью управляют все.' : 'Плеером и очередью управляют ведущий и модераторы.'}</p>
      )}
      {creator && (
        <button
          type="button"
          className={sure ? 'btn btn-ghost btn-sm btn-danger is-sure' : 'btn btn-ghost btn-sm btn-danger'}
          onClick={() => (sure ? send({ t: 'disband' }) : setSure(true))}
        >
          <Icon name="x" />
          <span className="swap">
            <span hidden={sure}>Распустить комнату</span>
            <span hidden={!sure}>Точно? Все выйдут</span>
          </span>
        </button>
      )}
    </>
  );
}
