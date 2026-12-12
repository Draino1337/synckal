import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Submit } from '../lib/room.ts';
import { thumb } from '../lib/util.ts';
import { Icon } from './Icon.tsx';

type Row = { id: string; title: string; url: string; checked: boolean; duplicate?: boolean; error?: string };
type Mode = 'links' | 'playlist' | 'search';

function parse(text: string, existing: string[]): Row[] {
  const seen = new Set(existing);
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((url) => {
      const id =
        (/^[\w-]{11}$/.test(url)
          ? url
          : url.match(
              /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?[^\s]*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?:[?&#/].*)?$/i,
            )?.[1]) || '';
      const duplicate = !!id && seen.has(id);
      seen.add(id);
      return { id, title: url, url, checked: !!id && !duplicate, duplicate };
    });
}
function playlistId(value: string) {
  if (/^[\w-]{2,100}$/.test(value)) return value;
  try {
    return new URL(value, location.origin).searchParams.get('list') || '';
  } catch {
    return '';
  }
}

interface Props {
  initial: string;
  existing: string[];
  free: number;
  online: boolean;
  submit: Submit;
  close: () => void;
  notify: (text: string) => void;
}
export function ImportVideos({ initial, existing, free, online, submit, close, notify }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const firstMode = initial.includes('list=') && !/\s/.test(initial) ? 'playlist' : 'links';
  const [mode, setMode] = useState<Mode>(firstMode);
  const [value, setValue] = useState(initial);
  const [rows, setRows] = useState<Row[]>(() => (firstMode === 'links' ? parse(initial, existing) : []));
  const [next, setNext] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const stopped = useRef(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    stopped.current = false;
    return () => {
      stopped.current = true;
      el.close();
    };
  }, []);
  const update = (text: string, kind = mode) => {
    setValue(text);
    setNext('');
    setMessage('');
    setRows(kind === 'links' ? parse(text, existing) : []);
  };

  async function load(page = '') {
    const q = value.trim();
    const list = playlistId(q);
    if (mode === 'playlist' && !list) return setMessage('Вставь ссылку на плейлист YouTube.');
    const params = new URLSearchParams(mode === 'playlist' ? { list } : { q });
    if (page) params.set('page', page);
    setLoading(true);
    setMessage('');
    try {
      const res = await fetch('/api/catalog?' + params, { signal: AbortSignal.timeout(12000) });
      const data = await res.json();
      if (!res.ok) return setMessage(data.error);
      const previous = page ? rows : [];
      const seen = new Set([...existing, ...previous.map((r) => r.id)]);
      const more = data.items.map(({ id, title }: { id: string; title: string }) => {
        const duplicate = seen.has(id);
        seen.add(id);
        return { id, title, url: id, checked: mode === 'playlist' && !duplicate, duplicate };
      });
      setRows([...previous, ...more]);
      setNext(data.next || '');
      if (data.skipped) setMessage('Пропущено недоступных видео — ' + data.skipped);
      else if (!more.length) setMessage('Ничего не найдено.');
    } catch {
      setMessage('Не удалось загрузить видео. Можно вставить ссылки вручную.');
    } finally {
      setLoading(false);
    }
  }

  const selected = rows.filter((r) => r.checked);
  const toggleAll = (checked: boolean) => {
    let left = free;
    setRows(rows.map((r) => ({ ...r, checked: checked && !!r.id && !r.duplicate && left-- > 0 })));
  };
  async function start() {
    if (!selected.length || selected.length > free || busy || !online) return;
    stopped.current = false;
    setBusy(true);
    setDone(0);
    setMessage('');
    const accepted = new Set<Row>();
    const errors = new Map<Row, string>();
    // Небольшие порции сохраняют порядок и ограничивают параллельные запросы.
    for (let i = 0; i < selected.length && !stopped.current; i += 5) {
      const portion = selected.slice(i, i + 5);
      await Promise.all(
        portion.map(async (row) => {
          const error = await submit({ t: 'add', url: row.url });
          if (error) errors.set(row, error);
          else accepted.add(row);
        }),
      );
      setDone(accepted.size);
      if (portion.every((row) => errors.has(row))) break;
    }
    setBusy(false);
    const remaining = rows.filter((r) => !accepted.has(r));
    if (remaining.some((r) => !r.id || r.checked)) {
      setRows(remaining.map((r) => ({ ...r, error: errors.get(r) })));
      if (mode === 'links') setValue(remaining.map((r) => r.url).join('\n'));
      setMessage('Добавлено — ' + accepted.size + '. Проверь оставшиеся строки.');
    } else {
      notify('Добавлено видео — ' + accepted.size);
      close();
    }
  }

  return createPortal(
    <dialog
      className="import-videos"
      ref={dialog}
      aria-labelledby="import-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="import-bar">
        <h2 id="import-title">Добавить видео</h2>
        <button aria-label="Закрыть" className="btn btn-ghost btn-sm" disabled={busy} onClick={close}>
          <Icon name="x" />
        </button>
      </div>
      <div className="import-tabs">
        {(['links', 'playlist', 'search'] as const).map((type) => (
          <button
            key={type}
            disabled={busy || loading}
            aria-pressed={mode === type}
            onClick={() => {
              if (type !== mode) {
                setMode(type);
                update('', type);
              }
            }}
          >
            {{ links: 'Ссылки', playlist: 'Плейлист', search: 'Поиск' }[type]}
          </button>
        ))}
      </div>
      {mode === 'links' ? (
        <textarea
          aria-label="Список ссылок"
          placeholder="Вставь ссылки через пробел или с новой строки"
          rows={3}
          value={value}
          maxLength={40000}
          disabled={busy}
          onChange={(e) => update(e.target.value)}
        />
      ) : (
        <form
          className="import-bar"
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
        >
          <input
            aria-label={mode === 'playlist' ? 'Ссылка на плейлист' : 'Запрос'}
            disabled={busy || loading}
            value={value}
            placeholder={mode === 'playlist' ? 'Ссылка на плейлист' : 'Название видео'}
            onChange={(e) => update(e.target.value)}
          />
          <button className="btn btn-sm btn-ghost" disabled={busy || loading || !value.trim()}>
            {loading ? 'Загрузка…' : mode === 'playlist' ? 'Загрузить' : 'Найти'}
          </button>
        </form>
      )}
      {!!rows.length && (
        <div className="import-bar">
          <span>
            Выбрано {selected.length} · Мест {free}
          </span>
          <button className="q-tool" disabled={busy} onClick={() => toggleAll(!selected.length)}>
            {selected.length ? 'Снять выбор' : 'Выбрать до лимита'}
          </button>
        </div>
      )}
      {!!(rows.length || next) && (
        <div className="import-results">
          {rows.map((r, i) => (
            <label key={i}>
              <input
                type="checkbox"
                checked={r.checked}
                disabled={!r.id || busy}
                onChange={() => setRows(rows.map((row) => (row === r ? { ...row, checked: !row.checked } : row)))}
              />
              {r.id && <img alt="" width="52" height="30" loading="lazy" src={thumb(r.id)} />}
              <span>
                {i + 1}. {r.title}
                <small>{!r.id ? 'Неверная ссылка' : r.error || (r.duplicate ? 'Повтор' : '')}</small>
              </span>
            </label>
          ))}
          {next && (
            <button className="q-tool" disabled={busy || loading} onClick={() => load(next)}>
              Загрузить ещё
            </button>
          )}
        </div>
      )}
      {(message || !online || (selected.length > free && !busy)) && (
        <p role="status">{!online ? 'Ожидаем подключения…' : selected.length > free && !busy ? 'Уменьши число выбранных видео.' : message}</p>
      )}
      <div className="import-bar">
        <button
          className="btn btn-primary btn-sm"
          disabled={busy || loading || !online || !selected.length || selected.length > free}
          onClick={start}
        >
          {busy ? 'Добавлено ' + done + ' из ' + selected.length : 'Добавить выбранные'}
        </button>
        {busy && (
          <button
            className="q-tool"
            onClick={() => {
              stopped.current = true;
            }}
          >
            Стоп
          </button>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
