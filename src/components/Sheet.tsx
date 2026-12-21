import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Icon } from './Icon.tsx';

const wide = matchMedia('(min-width: 1081px)');
const subscribe = (cb: () => void) => {
  wide.addEventListener('change', cb);
  return () => wide.removeEventListener('change', cb);
};
/** комната в две колонки: видео слева, панель справа */
export const useWide = () => useSyncExternalStore(subscribe, () => wide.matches);

/**
 * Окно правой колонки: профиль, настройки, участники. На широком экране ложится поверх колонки,
 * и видео остаётся на виду и в управлении; на узком — обычное окно на весь экран.
 */
export function Sheet({ title, page, back, onClose, children }: {
  title: string;
  page?: string; // что внутри: сменилось — новое содержимое открывается с начала
  back?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const modal = !useWide();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef(document.activeElement as HTMLElement | null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current!;
    if (modal) el.showModal();
    else el.show();
    return () => {
      el.close();
      // колонка под окном оживёт только в следующем кадре — тогда и возвращаем фокус открывшей кнопке
      requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
    };
  }, [modal]);

  // перешли внутри окна (список → карточка): нажатой кнопки уже нет, фокус переносим в начало
  useEffect(() => {
    if (!ref.current!.contains(document.activeElement)) ref.current!.querySelector<HTMLElement>('button')?.focus();
  }, [page]);

  useEffect(() => {
    if (modal) return; // там Esc обрабатывает сам браузер (событие cancel)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && close.current();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [modal]);

  return (
    <dialog
      ref={ref}
      className="sheet px"
      aria-label={title}
      onCancel={(e) => {
        // у выбора файла тоже есть «cancel», и он всплывает
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
    >
      <header className="sheet-head">
        {back && (
          <button type="button" className="tool" onClick={back} aria-label="Назад" title="Назад">
            <Icon name="back" />
          </button>
        )}
        <h2>{title}</h2>
        <button type="button" className="tool" onClick={onClose} aria-label="Закрыть" title="Закрыть (Esc)">
          <Icon name="x" />
        </button>
      </header>
      <div className="sheet-body" key={page}>{children}</div>
    </dialog>
  );
}
