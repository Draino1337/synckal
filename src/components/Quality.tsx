import { useEffect, useState } from 'react';
import { Icon } from './Icon.tsx';

const labels = new Map(Object.entries({
  tiny: '144p', small: '240p', medium: '360p', large: '480p',
  hd720: '720p', hd1080: '1080p', hd1440: '1440p', hd2160: '4K', hd4320: '8K',
}));

// Уровень доступен только в некоторых версиях встроенного плеера.
export function QualityButton({ actual, disabled, open }: { actual: string; disabled: boolean; open: () => void }) {
  const label = labels.get(actual);
  const title = label ? `Качество YouTube · сейчас ${label}` : 'Качество YouTube';
  return (
    <button className="pl-btn pl-qbtn" onClick={open} disabled={disabled} aria-label={title} title={title}>
      <Icon name="gear" size={16} />
      <span>{label ?? 'Качество'}</span>
    </button>
  );
}

export function QualityPanel({ actual, close }: { actual: string; close: () => void }) {
  const label = labels.get(actual);
  return (
    <div className="pl-settings" role="group" aria-label="Настройка качества YouTube">
      <div className="pl-guide">
        <Icon name="gear" size={18} />
        <span>Настройки YouTube</span>
        <Icon name="arrow" size={14} />
        Качество
      </div>
      <span className="pl-resolution" aria-live="polite">
        {label && <><span>Сейчас</span> <b>{label}</b></>}
      </span>
      <button className="pl-done" autoFocus onClick={close}>
        <Icon name="check" size={16} /> Готово
      </button>
    </div>
  );
}

// Клики внутри iframe не всплывают. При переходе фокуса в YouTube убираем подсказку.
export function QualityHint() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const hide = () => setVisible(false);
    const timer = window.setTimeout(hide, 6500);
    window.addEventListener('blur', hide, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('blur', hide);
    };
  }, []);
  if (!visible) return null;
  return (
    <div className="pl-quality-hint" role="status">
      <span>Тут выбери качество</span>
      <svg viewBox="0 0 84 54" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 48 Q58 53 77 5 M61 12 L77 5 L81 22" />
      </svg>
    </div>
  );
}
