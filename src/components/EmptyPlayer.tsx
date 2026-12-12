import { useEffect, useRef, useState } from 'react';
import { CatTV, NightSky } from './StandbyArt.tsx';
import { ScatterWord } from './ScatterWord.tsx';
import { Icon } from './Icon.tsx';
import '../styles/standby.css';

interface Props {
  canControl: boolean;
  invite: () => void;
  copied: boolean;
}

export function EmptyPlayer({ canControl, invite, copied }: Props) {
  const [awake, setAwake] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const stroke = () => {
    clearTimeout(timer.current);
    setAwake(true);
    timer.current = window.setTimeout(() => setAwake(false), 2000);
  };
  const focusLink = async () => {
    // Поле находится вне полноэкранного плеера.
    if (document.fullscreenElement) await document.exitFullscreen();
    document.getElementById('add-url')?.focus();
  };

  return (
    <div className="pl-empty">
      <NightSky />
      <div className="standby">
        <button
          type="button"
          className={'standby-cat' + (awake ? ' is-awake' : '')}
          aria-label="Погладить кота на телевизоре"
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') stroke();
          }}
          onClick={stroke}
        >
          <CatTV />
        </button>
        <h2 className="standby-title">
          Что <ScatterWord text="посмотрим?" />
        </h2>
        {canControl ? (
          <div className="standby-actions">
            <button className="btn btn-primary" type="button" onClick={focusLink}>
              <Icon name="link" size={18} /> Вставить ссылку
            </button>
            <button className="btn btn-ghost" type="button" onClick={invite}>
              <Icon name={copied ? 'check' : 'users'} size={18} />
              {copied ? 'Скопировано' : 'Пригласить друга'}
            </button>
          </div>
        ) : (
          <p className="standby-note">Видео могут включить ведущий и модераторы.</p>
        )}
      </div>
    </div>
  );
}
