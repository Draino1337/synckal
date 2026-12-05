/** Мелочи: время, хранилище, имя гостя, разбор ссылок YouTube на клиенте. */
import { useState } from 'react';

export const fmtTime = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem('synckal:' + key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem('synckal:' + key, value);
    } catch {
      /* приватное окно — живём без памяти */
    }
  },
};

/** постоянный id клиента: по нему сервер узнаёт ведущего после перезагрузки страницы */
export function clientId() {
  let id = store.get('cid');
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    store.set('cid', id);
  }
  return id;
}

// ник по умолчанию при входе в комнату — герои игр
const NAMES = [
  'Марио', 'Луиджи', 'Линк', 'Зельда', 'Соник', 'Наклз', 'Пикачу', 'Кирби', 'Йоши', 'Самус',
  'Мастер Чиф', 'Гордон Фримен', 'Аликс Вэнс', 'Лара Крофт', 'Геральт', 'Цири', 'Йеннифэр', 'Плотва',
  'Кратос', 'Атрей', 'Солид Снейк', 'Клауд Страйф', 'Тифа', 'Сефирот', 'Данте', 'Вергилий',
  'Артас', 'Тралл', 'Иллидан', 'Гаррош', 'Пудж', 'Инвокер', 'Крипер', 'Стив', 'Эндермен',
  'Шепард', 'Гаррус', 'Джонни Сильверхенд', 'Ви', 'Артур Морган', 'Довакин', 'Сэм Фишер',
  'Альтаир', 'Эцио', 'Пакман', 'Рейман', 'Крэш', 'Спайро', 'Сталкер', 'Стрелок', 'Шрам',
];
export const randomName = () => NAMES[(Math.random() * NAMES.length) | 0];

export const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

/** новогоднее оформление (снег, гирлянда): с 1 декабря по 10 января */
export const WINTER = ((d) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 10))(new Date());

const YT_RE = /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?[^\s]*v=|shorts\/|live\/|embed\/)|youtu\.be\/)[\w-]{11}[^\s]*/i;
/** первая ссылка на YouTube в тексте (для кнопки «в плейлист» в чате) */
export const findYoutube = (text: string) => text.match(YT_RE)?.[0] ?? null;

/** код комнаты из того, что вставили в поле: код или ссылка вида …/r/код */
export function roomFromInput(input: string) {
  const s = input.trim().toLowerCase();
  const m = s.match(/\/r\/([a-z0-9-]{3,32})/) ?? s.match(/^([a-z0-9-]{3,32})$/);
  return m ? m[1] : null;
}

/** «Пригласить»: копирует ссылку на комнату; copied ~1,6 с после копирования — показать «Скопировано» */
export function useInvite(id: string | null) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const link = location.origin + '/r/' + id;
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      // Clipboard API недоступен (нет https, фокуса или разрешения) — старый способ через скрытое поле
      const ta = document.createElement('textarea');
      ta.value = link;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.append(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {}
      ta.remove();
    }
    if (!ok) return void prompt('Скопируй ссылку:', link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return [copied, copy] as const;
}
