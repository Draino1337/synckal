import { useEffect, useRef, useState } from 'react';
import { usePath, link } from './router.ts';
import { Starfield } from './components/Starfield.tsx';
import { AsciiLogo } from './components/AsciiLogo.tsx';
import { Garland } from './components/Garland.tsx';
import { HeaderSky } from './components/HeaderSky.tsx';
import { HeaderStatus, type Presence } from './components/HeaderStatus.tsx';
import { LostSofa } from './components/LostSofa.tsx';
import { HeaderClock } from './components/HeaderClock.tsx';
import { Home } from './pages/Home.tsx';
import { RoomScene } from './components/RoomScene.tsx';
import { Room } from './pages/Room.tsx';
import { usePrefs } from './lib/prefs.ts';
import { WINTER } from './lib/util.ts';

export default function App() {
  const path = usePath();
  const m = path.match(/^\/r\/([a-z0-9-]{3,32})\/?$/i);
  const roomId = m ? m[1].toLowerCase() : null;
  const isHome = path === '/';
  const [inRoom, setInRoom] = useState(false);
  const face = useRef<HTMLPreElement>(null);
  const [lobby, setLobby] = useState<Presence | null>(null);
  const leaving = isHome && inRoom;
  const { festive } = usePrefs();
  const lost = !roomId && !isHome;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);

  // первая открытая страница выходит мозаикой (.intro-in), следующие — обычным всплытием
  const section = roomId ?? path;
  const first = useRef<string | null>(null);
  if (first.current === null) first.current = section;
  else if (first.current && first.current !== section) first.current = '';

  const pageClass = roomId || leaving ? 'page room-transition' : section === first.current && isHome ? 'page intro-in' : 'page';

  return (
    <>
      <Starfield snow={festive} />
      <header className="hdr">
        <div className="hdr-in">
          <a href="/" onClick={(e) => (location.pathname === "/" ? (e.preventDefault(), window.scrollTo({ top: 0, behavior: "smooth" })) : link(e))} className="logo" aria-label="divan.watch — на главную">
            <AsciiLogo face={face} path={roomId ? '/r/' + roomId : ''} />
          </a>
          <HeaderSky face={face} />
          <HeaderStatus home={isHome} lobby={lobby} inRoom={inRoom} />
          <HeaderClock />
        </div>
        {WINTER && festive && <Garland />}
      </header>
      <main key={section} className={pageClass}>
        {leaving && <RoomScene mode="leave" />}
        {roomId ? (
          <Room id={roomId} onPresence={setInRoom} />
        ) : lost ? (
          <div className="wrap lost">
            <LostSofa />
            <h1>Такой страницы нет</h1>
            <p>Комнаты живут по адресу вида /r/код.</p>
            <a className="btn btn-primary" href="/" onClick={link}>
              На главную
            </a>
          </div>
        ) : (
          <Home onPresence={setLobby} />
        )}
      </main>
    </>
  );
}
