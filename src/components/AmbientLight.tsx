import { useEffect, useRef, useState } from 'react';
import { thumb } from '../lib/util.ts';
import { storyFrame, type Storyboard } from '../lib/videoInfo.ts';

interface Props {
  id: string;
  storyboard: Storyboard | null;
  time: number;
  duration: number;
  playing: boolean;
}

// YouTube lives in a cross-origin iframe. Reuse the seek preview without
// reading pixels or running an animation loop alongside the player.
export function AmbientLight({ id, storyboard, time, duration, playing }: Props) {
  const first = useRef<HTMLCanvasElement>(null);
  const second = useRef<HTMLCanvasElement>(null);
  const [sheet, setSheet] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState('');
  const front = useRef<HTMLCanvasElement | null>(null);
  const story = storyboard && (storyboard.interval || duration)
    ? storyFrame(storyboard, time, duration) : null;
  // A missing sheet falls back to the cover; the next sheet is tried again.
  const frame = story?.url === failed ? null : story;
  const cover = thumb(id);
  const url = frame?.url ?? cover;
  const x = frame?.x ?? 0;
  const y = frame?.y ?? 0;
  const w = frame ? storyboard?.w : undefined;
  const h = frame ? storyboard?.h : undefined;

  useEffect(() => {
    const image = new Image();
    image.decoding = 'async';
    image.fetchPriority = 'low';
    image.onload = () => setSheet(image);
    image.onerror = () => { if (url !== cover) setFailed(url); };
    // Skip intermediate sheets when seeking repeatedly.
    const timer = window.setTimeout(() => { image.src = url; }, 150);
    return () => {
      clearTimeout(timer);
      image.onload = image.onerror = null;
    };
  }, [url, cover]);

  useEffect(() => {
    if (!sheet || sheet.src !== new URL(url, document.baseURI).href) return;
    const next = front.current === first.current ? second.current : first.current;
    if (!next) return;
    const width = w ?? sheet.naturalWidth;
    const height = h ?? sheet.naturalHeight;
    // Crop letterboxing before diffusing the colours outside the player.
    next.getContext('2d')?.drawImage(sheet, x + width * .06, y + height * .14,
      width * .88, height * .72, 0, 0, next.width, next.height);
    front.current?.classList.remove('lit');
    next.classList.add('lit');
    front.current = next;
  }, [sheet, url, x, y, w, h]);

  return (
    <div className={playing ? 'pl-light active' : 'pl-light'} aria-hidden="true">
      <canvas ref={first} width={32} height={18} />
      <canvas ref={second} width={32} height={18} />
    </div>
  );
}
