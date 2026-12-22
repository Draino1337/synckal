/**
 * Портреты 24×24. У симметричных строк храним только левую половину (12 столбцов).
 * E и W — глаза: на кадре «моргнул» они закрываются.
 */
const SPRITES: Record<string, string> = {
  shush: `
.....oo.................
....oggo................
....owggo.......oo......
....owwGgo.....oggo.....
....owwgGgo...ogwgo.....
....ogggGggoooGgwgo.....
....ogGkkkkGwggGggo.....
...ogGkWEEEkwwgGwgo.....
...owgkEEEEkgwwgkkgo....
..oggggkEEkgwwwgkWko....
..ogGGggggwwwwggkEko....
..owggggwwwwwwwwgCCgo...
..oggGgwwwwwwwwHtttho...
.gowggwwgwgwwwwwhHHgo...
..ogwwwwwwwoowwwwHwo....
gggwwwwwwwoyyowwwkwo....
..ogwwwwwwoYyowkkggog...
.g.owwgwwwoYyogggooggg..
...owgwwwoyyyoowoo......
..ogwwwCoyyyyyYow.o.....
..ogwwwoyyYyyYYooyyo....
..omgwoyyyYooayoyo......
.oggmmoayyYaaayoowwgo...
.oggwwoayyyyyyoowwwwo...`,
  like: `
.............oo.........
..oo........oggo........
..ogo......ogwgo.....oo.
..owgooooogwwgGo....opro
..ogwggwGggggGGo...opsro
..oggGwgwggkkkgo...oppro
.oggkkkwwwkWEEko..ospro.
.ogkWEEkwwkEEEko..ospro.
.oGkEEkgwwgggggo.ossro..
.ogggwwHHHwwwwgoowwwwoo.
.ogGwwwtHhwwwwgowwwwwwwo
gggwwwwwHwwwwwoowwwwwwwo
.ogwwwwkHkwwwwoggggggggo
ggogwwwwwwwwwogwwwwwwwwo
..ogggwwwwwggogggggggggo
..oGwggggggggogwwwwwwwo.
..ogwwwwwwwwwoggggggggo.
.oGwwwwwwwwwwwowwwwwwo..
.ogwwwwwwwwwwwommmmmmo..
.ogwwwwwwwwwwwoddddddo..
ogggwwwwwwwwwgwwwwwgo...
oGGgwwwwwwwwwgwwwggo....
oGGggwwwwwwwwwoooo......
ogGggwwwwwwwwwo.........`,
  laugh: `
...............oo.......
..............ogwo......
.............ogwpgo.....
.......oo...ogwwwwgo....
.......ogooogwwwwwwgo...
.......ogwwwwwppwwwwgo..
........owwwgghhgggwgo..
........owwGgwgggwGgwo..
........owggwHHHHgwgwo..
........owgHwwkkwwHwoo..
........owgHkwkkwkkgwo..
........owgHkkkkkkHgwo..
......ooowgHkkkkkkHgwo..
....ooyyyoogHRrrRHgwo...
..ooyyycyyyoHppprHgwo...
.ooyyyyaayyoHppprHgwo...
oyyyyyyYaaogwRpprgwgwo..
oyyyyyYYooYowgRrggwwgwo.
oyyYyyYoyyYowwgggwwwwwo.
oyyYyyYoyyomwwwwwwwwwwo.
oaaYaaYaooyyommmmmmmmmo.
.ooooooyyyyyooodddddddo.
......oaaaao............
.......oooo.............`,
  pong: `
....oo......
....oco.....
....ocCo....
....ocCo....
....occCo.oo
....occcCoow
....oCcccwww
....oCcccwww
....occcwwww
....ocGEEwww
....owGEEwww
....owwwwgww
...gogwwwwgp
..g.owwwwwgp
...gowwwwwwR
..g.owgwwwwH
.g.owwwggHHR
...owwwwgkrpprkgwwwooo..
...owwwwgkrpprkgwwofffo.
...owwwwgkrpprkgwofffffo
..owwwwwgkrpprkgwofrfffo
..owwwwwgkrrrrkgwwooffao
..ommwwwggkkkkggwwwmooyo
..odmmwwwwggggwwwwmmdooy`,
  doublecat: `
................oo......
.oo............oCco.....
.oCoo.........oCpco.....
.oCpcoo.oooooocpcco.....
.oCppccocccccccCCCo.....
..oCcccccwwwwwwccccoo...
..otccHHccwwccHHcccco...
...ohcccccwppwccccccco..
..ohcccccChhhhhhCCccCo..
..ohccccChwwwwwwwwhCCo..
.ohhccCChwwwwwwwwwwhCCo.
.ohhccCohwEEEwwwEEEwhCo.
.ohhcCohwwEWEwwwEWEwhCo.
.ohhcCohwwwgwwpwwgwwhCo.
.ohhCCohwccwwwhwwwcwhCo.
.ohcCCChwwwwhhwhhwwwhCo.
.ohcCCCohcwwwwwwwwchCCo.
.ohcCCCCohCCCCCCCChCCCo.
.ohccccCCohhhhhhhhCCCCo.
.ohccccccCCCCCCCCCCccco.
.occmmcccccccccccccmmco.
.occmmmmmcccccccmmmmmco.
occCddmmmmmmmmmmmmmddcco
occccccdddddddddddccccco`,
  fisheye: `
....o.......
...oyo...ooo
...ocyoooyyy
..occyyayyyc
..oyyaayyycw
..oaaHhhccww
.oayHkkkhcww
.oyHykWEkhww
.oCHykEEEyww
occyyEEEEyww
oaccykkkycww
oycccccccwww
occcwwwwwwww
oCwwwwwwwwpp
oCwwwwwwgppr
.oywwwwwwHrr
.oywwwwwwwgR
..oywwwwwwwH
..ocwwwwgHHH
..ocwwwwgckk
..oycwwwwHrr
..oycwwwwwgg
.oyymwwwwwww
.oyydmmwwwww`,
  wink: `
............
.oo.........
.oao........
.oyao.....oo
..oyaaoooyyy
..oyaaaAyaAa
..oyyyyAyaAa
..oaaayyyaay
..oaayyyyyyy
.oyyyAAayyyy
.oaayyhhyyyyyykkkkyyyao.
.oyyHhhhHyyyyyEWEEyaayo.
.oyhyyyaahyyyyEEEEyyyyo.
.oyaayycccyyyyykkyyyaao.
.oayyycccctt
.oayycccccHH
.oaycccccccH
.oyycccccHHc
..oyyccchccc
..oayyyyyccc
..oaaaayyyyy
.oammmmaaaaa
.oayadmmmmmm
.oayaaaadddd`,
  loaf: `
............
............
............
............
.........ooo
......ooottt
....ootttCCC
...otCCCyyyy
..otCyyyCyCy
.oohhhhttCyC
.otCCCCttCCC
.othhCytyyyy
ottttCyyyyyy
otttcHhhhyCy
ottCccEWEEHC
othhCCCkkkCC
ohhhhtCCCCCt
oHhhhhttCCCt
oHhhhhttthhh
ohhhhhtttttt
.oohhhttttCC
.ommohhhhhht
.ottmmoooohh
.othhdmmmmmm`,
  fangs: `
...oo.......
...oyo......
...oyyo.....
...oypyo..oo
...oapcyooyy
...oayccyyaa
..oyaayyyyya
..oyHhhhyycy
.oyHyyyyhcyy
.oyyWyykyhcy
.ocycyyEyhcy
oayycyyEycya
oyyccccccyaa
oaaccwwwwctt
oycwwwwwcHpp
ocwwwwwwwwgR
.owwwwwwwwwH
.owwwwggccHH
..owwgHwkrrr
..owwwwHkppp
...owwwwwggg
..oywwwwwwww
..oymmwwwwww
..oyddmmmmmm`,
  ginger: `
..oo........
..oyoo......
..oayao..ooo
..oapaaooyya
..oappayyaAa
..oycpayAaAa
..oyycyaayyc
..oaaycHhhcy
..oyaCHkkkhy
.oaycckWEEky
.oaycckEEEky
.oAaCckEEEky
.oaayyHykyhy
.oAaaaccyyaa
.oaaaaacccrr
.ggAaccccHrr
..oagwwwwwwR
.ggAawwwwwwH
.oaaaywwwHHc
.oaAaaaycccc
.oAaaooooooo
.oaaammmmmml
.oAaaddmmmyy
.oaaayaaaddy`,
  glare: `
.oo.........
.ogo........
.oGgo.......
..ogGoo.....
..oGgggooooo
...oGgGggGgg
...oggCggGgCGgggCGggo...
...ogCCcgggCGgggCCGgo...
..ogHhhCCCgCGgggghHGgo..
..ogcEEEECgCGggEEEECgo..
.oggcEWEEECgGgEWEEECggo.
.ogCccEEEcCgGgEEEcccggo.
.ogggcccccCgGgggcCGGGgg.
.oggggcccCCgGggCCgGGggo.
..ogCcccccHHHHgCCCggGg..
.ggoggcccccHHcggggggogg.
..oggggccccHHcgggggGGo..
.g.oGGgggggc
..goGGGGGGGG
...ogggGGGGG
..oGgwwwgggg
..oggwwwmmmm
..oGgggwwddd
..oGGgggwwww`,
  creepy: `
..oo........
..oGo.......
..oGGo.....o
..oGGgooooog
.ookGGgggggg
.owgggwwwwww
owwwwggwwwww
owkkkkkkkgww
okkkgwwgkkgw
okkwkkkkwkkg
okkwkkkkwkkg
ogkkgwwgkkgw
ogggkkkkgwww
okggwwwwwwww
okkgwwwwwgkk
okkkgwwwwwkk
.okkkkgwwwwk
.ogkkkkkkkkk
.oggkkkkkkkk
..ogkkkkkkkk
..owggkkkkkk
.owwwggkkkkk
.owmwwggkkkk
owwmmwwggggg`,
  voidcat: `
..................GG....
...GG............GGG....
..GGqG.........GGqqG....
..GGqqGGGGGGGGGqqqqqG...
..GGqqqqqqqqqqqqkkqqG...
..GqqqqkkkkkkkkkkkqqG...
.GCqqkkkkkkkkkkkkkqqGG..
.GCqkkGGGkkkkkkGGGkqqG..
.GCkkGkkkGkkkkGkkkGkqG..
.GqkGkkkwkGkkGkkkwkGkG..
.GqkGkkkkkGkkGkkkkkGkG..
.GqkCkkkkkCkkCkkkkkCkG..
.GqkCkkkkkCkkCkkkkkCkG..
.GqkkCkkkCkkkkCkkkCkqG..
.GqqkkCCCkkqqkkCCCkkqG..
..GqqkkkkkGqqGkkkkkqG...
..GqqkkkkkkGGkkkkkkqG...
...GqqkkkkkkkkkkkkkG....
....GqkkkkkkkkkkkkG.....
.....GGqqkkkkkkkGG......
......ogooooooooo.......
......oqqlmmmmmo........
.....oqqqkmdmdkqo.......
....oqqqkkkyykkkqo......`,
  batcat: `
GG..........
GgGGG.......
.GqggGGG.GGG
..GqqqGGGqqq
...Gqqqqqqqq
....Gqkkkkkk
....GGkGGGkk
....GqgkEkGk
....GqgkEkgk
....Gqkgggkk
.....Gqkkkqk
.....GGqkqqq
.....GqkkgGq
.....Gqkkkko
......Gkkkkk
......Gqkkkq
......Gqkkkk
.....Gqkoqqq
.....Gqqkooo
....Gqqkkmmd
....Gqqkkkdd
...Gqqkkkkkk
...Gqqkkkkkk
..Gqkkkkkkkk`,
  grin: `
.........ooo
.......ooqqq
......oqqGGG
.....oqqGUuB
....oqGUubgg
....oGUbgwww
...oGUbgwwww
...oGgggggww
..ogqkkkkkgw
..ogwokyyokw
..owwoyyEyow
.owwwoyyEyow
.owwwgoyyoww
.owwwwgggwwk
.ogwgwgwwwkk
.ogkkggwgwwk
..ogkkkkkkkk
..ogkwwgwwgw
...ogkwwgwwg
...owgkkwwww
....oggGkkkk
...omogggggg
..ommqoooooo
..odmqqqGGGG`,
};

const colors: Record<string, string> = {
  o: '#120b22',
  w: '#fdf8ff', W: '#ffffff',
  k: '#170f2b', E: '#170f2b', q: '#2c2352',
  g: '#a49dc0', G: '#4c4570',
  s: '#ffd2ae', S: '#e5a583',
  t: '#b0714c', T: '#8a5238',
  h: '#6b4130', H: '#452619',
  c: '#ffe8cb', C: '#cfa878',
  y: '#ffd069', Y: '#cf8f33',
  r: '#ff5f74', R: '#b02a45',
  b: '#8fe8ff', B: '#2f78c4',
  p: '#ff9cc2',
  a: '#ff963c', A: '#d7541b',
  f: '#ff4545',
  u: '#468aff', U: '#243c98',
  m: '#b8a7f0', l: '#d6ccf6', d: '#8573b6',
};

const isEye = (c?: string) => c === 'E' || c === 'W';

/** Полный рисунок 24×24. Блик в глазах везде с одной стороны: оба глаза смотрят вместе. */
function grid(id: string) {
  const g = SPRITES[id].trim().split('\n').map((r) => r.length === 12 ? [...r, ...[...r].reverse()] : [...r]);
  for (const r of g)
    for (let x = 12; x < 23; x++)
      if (r[x] === 'E' && r[x + 1] === 'W') {
        let from = x;
        while (from > 12 && r[from - 1] === 'E') from--;
        [r[from], r[x + 1]] = ['W', 'E'];
      }
  return g;
}

/** готовая картинка по ключу: один и тот же герой рисуется один раз */
const cache = new Map<string, string>();
export const isSprite = (id?: string): id is string => typeof SPRITES[id ?? ''] === 'string';

/** Рисуем портрет вчетверо крупнее, чтобы в превью пиксели оставались ровными. */
export function spriteUrl(id: string | undefined, closed = false) {
  if (!isSprite(id)) return null;
  const key = `${id}|${closed}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const cv = document.createElement('canvas');
  cv.width = cv.height = 24 * 4;
  const g = cv.getContext('2d')!;
  const px = grid(id);
  px.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c === '.') return;
      // веко — цветом соседа слева, нижний ряд глаза — чёрточка
      if (closed && isEye(c)) c = isEye(px[y + 1]?.[x]) ? (row.slice(0, x).reverse().find((n) => !isEye(n)) ?? 'm') : 'k';
      g.fillStyle = colors[c];
      g.fillRect(x * 4, y * 4, 4, 4);
    }),
  );
  const url = cv.toDataURL();
  cache.set(key, url);
  return url;
}

/** Верхняя строка героя посередине: на неё садится корона. */
export const headTop = (id?: string) => (isSprite(id) ? grid(id).findIndex((r) => r[11] !== '.') : 0);
