import type { CSSProperties } from 'react';
import { avatarUrl, isPicture } from '../lib/profile.ts';

interface Props {
  name: string;
  color: string;
  avatar?: string;
  size?: number; // сторона плитки, px; герои 24×24 ровнее всего на 24, 48, 96
}

/** Плитка с героем на фоне цвета участника; без героя — первая буква ника. */
export function Avatar({ name, color, avatar, size = 32 }: Props) {
  const url = avatarUrl(avatar, color);
  return (
    <i className={isPicture(avatar) ? 'ava is-pic' : url ? 'ava' : 'ava is-letter'} style={{ '--ava': color, '--size': size + 'px' } as CSSProperties} aria-hidden="true">
      {url ? <img src={url} alt="" draggable={false} /> : [...name][0]?.toUpperCase()}
    </i>
  );
}
