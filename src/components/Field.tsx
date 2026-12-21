import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon.tsx';

interface Props {
  label: string;
  value: string;
  max: number;
  icon?: string;
  placeholder?: string;
  required?: boolean; // пустое не сохраняем, а возвращаем прежнее
  onSave: (value: string) => void;
  children?: ReactNode; // кнопки в конце поля
}

/** Поле, которое сохраняется само: по Enter, при уходе из поля и при закрытии окна. */
export function Field({ label, value, max, icon, placeholder, required, onSave, children }: Props) {
  const [text, setText] = useState(value);
  // Новое значение подставляем прямо в этом рендере. Через эффект поле на миг считалось бы недописанным: вместо
  // кубика появлялась кнопка «Сохранить», нажатие доставалось ей, и она возвращала прежний текст
  const [from, setFrom] = useState(value);
  if (from !== value) {
    setFrom(value);
    setText(value);
  }
  const clean = text.trim();
  const save = () => {
    if (!clean && required) return setText(value);
    if (clean !== value) onSave(clean);
  };
  const last = useRef(save);
  last.current = save;
  useEffect(() => () => last.current(), []);

  return (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="q-field px px-well">
        {icon && <Icon name={icon} />}
        <input value={text} onChange={(e) => setText(e.target.value)} onBlur={save} maxLength={max} placeholder={placeholder} aria-label={label} />
        {clean !== value && (clean || !required) ? (
          <button key="ok" className="tool is-ok" aria-label="Сохранить" title="Сохранить (Enter)">
            <Icon name="check" size={14} />
          </button>
        ) : (
          children
        )}
      </label>
    </form>
  );
}
