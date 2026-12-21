/**
 * Герои-аватарки 24×24. Рисунок симметричный, поэтому хранится левая половина (12 столбцов), правая — отражение;
 * что не симметрично — отдельными точками в SPOTS.
 * Главный цвет (m, светлее — l, темнее — d) берётся из цвета участника: один герой у разных людей разный.
 * E, W и I — глаза: на кадре «моргнул» они закрываются.
 */
const SPRITES: Record<string, string> = {
  pilot: `
............
......oooooo
....oollllll
...ollmmmmmm
..olmmmmmmmm
..olmmmwwwww
..ommdbbbbbb
.oommdbwwbbb
.ogomdBBBBBB
.oggoqqqqqqq
.ogGoqqqsqqs
.oggoqssssss
.oggoqsWEsss
.ogooqsWEsss
..oo.osEEsss
.....opsssss
.....ossssrr
......osssss
....ooooosss
...olmmmoooo
..olmmmmmgww
..ommdmmmmgw
..ommdmmmmmg
..oddommdddd`,
  hunter: `
............
.......ooooo
.....oohhhhh
....ohhhhhhh
...ohhhhhhhh
...ohhhHHHHH
..ohhHHttttt
..ohhHtttttt
..ohHttggggt
..ohHttWEttt
..ohHttWEttT
..ohHttttttT
..ohHtTtttTT
..ohhogggggg
...ohoggggkk
...ohogggggg
....oogggggg
...omooggggg
..ommmoogggg
.olmmmmmoogg
.ommdmmmmmmm
.ohoddmmmmmm
.ohhoodddddd
.ohhhHooyyoo`,
  marine: `
............
......oooooo
....oollllll
...ollmmmmmm
..olmmmmmmmm
..olmmmmddmm
..ommmmdddmm
..ommooooooo
.goomokkkkkk
.gyomokyyykk
.gyomokywykk
.goomokyyykY
..ommokkkkyy
..omdmoookyw
..oddmmmoooo
...oddmggkgg
....oodgkkgg
.ooooooggggg
olllmooooooo
ollmmmoGGGGG
ommmmdogggwg
ommmdoGGGGGG
oddddoGgyygG
ooooooGGGGGG`,
  samurai: `
.oo.........
.oyo........
.oyyo.....oo
..oyyo...oll
..oyyyooolmm
...oyyyylmmm
....oyyyyymm
..ooommyyyyy
.olmmmmmmyyr
.ommmmdddddd
olmmdokkkkkk
ommdottttttt
ommdotkkkttt
oddottWEkttt
.oo.otWEtttt
....oRRRtttT
....oRrrRRRR
....oRrkkkkk
.....oRwkwkw
...oooRRkkkk
.oolmmooRRRR
olmmmmmmoooo
ommddmmdmmdm
oddooddodddd`,
  hacker: `
............
......oooooo
....ooGGGGGG
...oGGGGqqqG
..oGGGqqqqqq
..oGGqqkkkkk
..oGqqkkkkkk
.ooGqkkkkkkk
.ogGqkmmmmmm
.ogGokmkkkkk
.ogGokmkllkk
.ogGokmkllkk
.ooGokmkkkkk
..oGokmkkklk
..oGqkmkkkkl
..oGqkmmmmmm
..oGGqkkkkkk
...oGGqqkkkk
...ooGGGqqqq
..oGGGGGGqqq
.oGGqGGGmGGG
.oGqqGGGmGGm
.oGqoGGGGmGm
.oGqoqqqGGmm`,
  orc: `
.......ommmo
......omlmmm
......omlmmm
.....oommmmm
....onnnmmmm
...onnnnnnnn
...onnnnnnnn
.o.onNNNNnnn
onoonnNNNNNn
onnnnWEEnNnn
oNnnnWEEnnnn
.oonnnnnnnNN
...omnnnnnNN
...ommnnnnnn
...onmmkkkkk
...onwkkkkkk
...onwwNNNNN
....owwNNNNN
....oonnnnnn
.oohhooonnnn
ohhhhnnooooo
ohHhonnnnnnn
oHHonNnnyyyy
.ooonNnnnyYy`,
  elf: `
............
......oooooo
....oollllll
...olllmmmmm
..olmmmmmmmm
..olmmmmmmmm
..ommmyyyyyy
..ommmmdmyny
..ommdsssymy
..ommsssssss
o.omdsddsssd
sooodsWEssss
osssosWEssss
.osSssEEssss
..ooossssssS
..omopssssss
..ommossssrr
..ommmosssss
..ommmooosss
..omdmNNoSss
..omdNNNNoos
..omoNnNNNNo
..omoNnNNNyy
..odoNNNNNNN`,
  mage: `
.........ooo
........ommo
.......olmmm
.......olmmm
......olmmym
......ommmmm
.....olmmmmm
.....ommymmd
....olmmmmmm
..ooyyyyyyyy
oolmmmmmmmmm
oddddddddddd
.ooossssssss
...osgggssss
...oyyyyysyy
...oybWEyyyb
...oybEEysyb
...osyyyssSS
...owwssswww
..olowwwwwww
.olmowwwwkkw
.ommowwwwwww
.omddowwwwww
.oddmoowwwww`,
  necro: `
....o...o...
...owo.owo.o
...owwoowwow
...owwwwwwww
...ogwkwwkww
...oggwwwwgg
..oqqqqqqqqq
..oqqqqqqqqq
.oqqqkkkkkkk
.oqqkvvvvvvv
.oqqkvvvvvvv
.oqqvvGGGvvv
.oqqvvIWEvvv
.oqqvvIIEvvv
.oqqvvvvvvvV
.oqqkvVvvvvV
.ooqkvVvvvvv
..oqqkvvkkkk
..oqqqkvvvvv
.owowqqkvvvv
owwwwwowokkk
.ogwggwwwoww
.oqogqogggwg
.oqqqqqqooqo`,
  knight: `
..........or
.........ord
.........omm
........olmm
......ooolmm
....oowwwoom
...owwwggggo
..owwwggggGy
..owwgggggGy
..owwgggggGy
..owgggggGGy
..owyyyyyyyy
..owykkkkkky
..owykIIIkky
..owyyyyyyyy
..owgggggGGy
..owggGgGgGy
..ogggGgGgGy
...oggGgGgGy
...ooggggGGy
.ooggooooooo
owwggGomllmm
owggGGommmmm
oggGGoommdmm`,
  fox: `
..oo........
..owoo......
..owmwo.....
..owmmwo..oo
..owmmwwooww
..owmwwwwwww
..owwwwwwwww
.ooowwwwwwwm
.oqowwwwwwwm
.oqwwwwwwwwm
.oqwmmwwwwww
.oqwwkkkwwww
.oqwwwkIkwww
.oqowwwkkwww
.oqommwwwwww
.oqqowmmwwww
..oqqowwwwwk
..oqqqowwwwk
...oqqqoowww
..ooqqqqqooo
.oqqqrqqqqqq
.oqGqqrqqqqr
.oqGqqqrqqrq
.oqGoqqqrrqq`,
  pirate: `
.........ooo
.......ookkk
.....ookkkkk
....okkkkkww
..ookkkkkwkk
.oykkkkkkkww
.oyykkkkkwkw
..ooyyyyyyyy
...ommmmmmmm
...ommlmmmlm
...osSssssss
...oshhhhsss
.oyossWEssss
.oy.osWEsssS
..o.osssssSS
....oshhhhhh
....ohhhhrrr
....ohhhhhhh
.....ohhHhhh
...ooohhHhhh
.ooBBBohhhhH
oyBBBBwoohhH
oBBbBBwwwooh
oBBbBByBwwwo`,
  cowboy: `
............
......ooo.oo
.....oCCCoCC
.....oCCCCCC
....oCCCCCCC
....oCCCCCCC
....ohhhhhhy
.oo.oCCCCCCC
oCCooCCCCCCC
oCCCCCCCCCCC
.ooYYYYYYYYY
...oTTTTTTTT
...ottHHHttt
...ottWEtttt
...ottWEtttT
...ommmmmmmm
...olmmwmmmw
...ommmmmmmm
....ommwmmmw
...oooommmmm
..ohhhhoommm
.ohhHhhhComm
.ohHHhhhCCoo
.ohHohhyhCCC`,
  racer: `
............
......oooooo
....oollllww
...ollmmmmww
..olmmmmmmww
..olmmmmmmww
..ommmmmmmww
.olmmooooooo
.ommokkkkkkk
.ommoBBBBBBB
.ommobbBBBBB
.ommobbbBBBB
.omdoBbbbBBB
.omdokBBBBBB
.omddooooooo
..omdmmmmmww
..owwdmmmmkk
..oowwddmmmm
....oowwwddd
..oooooooooo
.owwmmmokkkk
owwmmmmmyyyy
owwmmdmmmmmy
owoddommmmmy`,
  robot: `
..........yy
..........yy
...........g
...oooooooog
..owwwwwwwww
.ogwggggggwg
.ogggggggggg
oogoGGGGGGGG
omgokkkkkkkk
omgokkIIIkkk
omgokkIWIkkk
omgokkIIIkkk
oogokkkkkkkk
.ogokkkmkkkk
.ogokkkkmmmm
.ogoGGGGGGGG
.oGgggggggwg
..oooooooooo
.....oGgGgGg
..oooooooooo
.omlggwwwwww
.ommggwgrygG
.oddggwggggg
.oGogGGGGGGG`,
  zombie: `
............
...o.oo.oooo
..ohohhohpph
..ohhhhhpprp
..ohhHhhpprp
..ohhhHhhhpp
...ohhvhhvhh
...ohvvvvvvv
...ovVVVvvvv
..oovvWWWvVv
.ovvvWWEWvvv
.ovVvWWEWvvv
.oovvvWWVvvV
...ovvVVvvvk
...ovvvvvvvv
...ovkvvvvvv
...ovkkkkkkk
...ovkwkkwkk
....ovkkkkkk
.....oovvvvv
...ooooovvvv
..ommmdmoooo
.olmmmdmmmmm
.omdmomdmmdo`,
  skeleton: `
............
......oooooo
....oollllll
...olmmmmmmm
..olmmmmmmmm
..ommmmmmmmm
..olllllllll
..odmdmdmdmd
.oowwwwwwwww
ogowwwwwwwww
oGowkkkkkwww
oGowkkkkkkww
oGowkkIIkkww
oGowkkIIkkww
ogowkkkkkwwk
.oowwkkkwwkk
...owwwwwwww
...oogwkwwkw
....ogwkwwkw
....ooggkggk
.......ooooo
...oookwkkww
..owwokkwwkw
..owgokwkkww`,
  slime: `
............
...........N
.......oo..N
......onno.N
......onnnoN
.......onnnN
........oooN
.......ooooo
.....oolllll
....olllmmmm
...ollmmmmmm
...olmmmwwww
..olwmmwwwww
..olmmmwwwII
..olmmmwwIEE
.ollmmmwwIEE
.olmmmmwwwII
.olmmmmmwwww
.ommmmmmmmmm
olmmdmmmmkkk
ommdmmmmmmkw
ommmmmmdmmmm
oddmmmdddmmd
.oodddoooddd`,
  dragon: `
.oo.........
.oco........
.occo.....o.
..occo...oyo
..oCcco.oyyy
...oCccooymm
....occllmmm
...ollmmmmmm
.oolmmmmmmmm
oldmmmmmmmmm
omddmddddmmm
.oodmWEEdmmm
...omWEEmmmm
...ommEEmmmm
....ommmmlll
....ommlllll
....omllkkll
....omllllll
....odkwkkkk
.....oddmmmm
..o..oodyyyy
.odo.omcccCC
odddoommcccc
oddddommcCCC`,
  alien: `
..oo........
.olmo.......
.olmo.......
..oomo......
....omoooooo
.....ollllll
...oolmmmmmm
..ollmmmWWWW
..olmmmmWIIE
.olmmmmmWIIE
.olmWWWmWWWW
.ommWIEmmmmm
.ommWIEmmmmm
.ommWWWmmmmm
.ommmmmmmmdm
..ommpmmmmmm
..odmmmkkkkk
...odmmmkkpp
....oddmmmmm
......oooddd
....oogggGoo
..oowwwwwggg
.owwwgwwwwwy
.owwgowwwggg`,
  mechanic: `
............
......oooooo
...o.ommmmmm
..olommlmmmm
..ommmlmmmmm
.oGGGGGGmGGG
.oGbbbbGGGbb
.oGbwbbGGGbw
.oGbbbbGmGbb
.oomGGGmmmGG
.olmmmsmmsmm
.ommdsssssss
.omdosWEssss
.omd.sWEssss
..ooosEEsssS
...opSpsssss
...ossssssss
....ossswwww
.....oosssss
...oYYoossss
..ossYYooooo
..osSYYwwwww
..ossYYYYYYY
..oGGoYYyYYY`,
  viking: `
oo..........
oco.........
occo........
occoo.oooooo
oCccoogggggy
.occcowwgggy
..oCcowggggy
...oogggggGy
...oYYYYYYYY
...oysysysys
...ossssssss
...osmmmmsss
...ossWEssss
...ossWEsssS
...ommssssSS
...ommmmmmmm
...olmmmmkkk
...olmmmmmmm
....ommdmmdm
..ohommdmmdm
.ohhhommdmdm
.ohHhoyyddym
.ohHhhoommmm
.ohhohhoommd`,
  vampire: `
............
......oooooo
....ookkkkkk
...okkGkkkkk
...okGkkkkkk
..okkkkkkkkk
..okkkvvkkkk
o.okkvvvvkkv
moookvvvvvvv
omdovvkkkvvv
omddovRWEvvv
ommdovRREvvv
.omdovvvvvvv
.ommdovvvvvV
.ommdovvvvvv
..ommovvrrrr
..ommdowvrrr
..ommddovvvv
...ommdoovvv
...ommmddoow
..okommmdoww
.okkkoommdow
.okGkkoommrr
.okGokkoomrR`,
  wanderer: `
............
......oooooo
....ooCCCCCC
...oCCCChCCC
..oCCCChCCCC
..oCChhhhhhh
..oChhGGGGGG
.oCChGGGGGGG
.oChGGoooGGG
.oChGollmoGG
.oChGolmmoGG
.oChGommdoGG
.oChGGoooGGG
.oChhGGGGGgg
.oCChGGGGgkk
..oChhGGGgkg
..oCChhGGgkk
...oCCChGGgg
...ooCCChhGG
..oCCCCCCChh
.oCChCCCCCCC
.oChhCYCCCCY
.oChoCCYYYYC
.oChoChCCCCC`,
  medic: `
............
......oooooo
....oowwwwww
...owwwwwwwr
..owwwwwwrrr
..owwwwwwwwr
..owwwwwwwww
..ommmmmmmmm
..ommmmmmmww
..olmmmmmwww
..owmmmmmmww
..owwttttttt
..owttgggttt
..owotWEtttt
..owotWEtttT
..owgtEEtttt
...owpttttTT
...owottttrr
....oootTttt
...ooowooTtt
..owwwwwoooo
.owwgwwwwwmm
.owwgwwwwmmm
.owgowwwwwmm`,
  cat: `
..oo........
.oyyo.......
.oypyo...ooo
.oyppyoooGGG
.oyyyyoGGGGG
.oyyyoGGyyyy
.oyyoGyyYyYy
..ooGGyyYyYy
..olloyyyyyy
.olmmoyyyyyy
.ommmoyWEEyy
.ommmoyWEEyy
.ommmoyyEEyy
.oddmoyyyyyr
..oddoywwwww
..oooywwwwwk
....oywwwkkw
.....oywwwww
......ooyyyy
....oolllooo
...olmmmmmll
...ommmmmwmm
...ommdmmwmm
...oyyodmmmm`,
  ghost: `
............
......oooooo
....oollllll
...ollllmmmm
..olllmmmmmm
..ollmmmmmmm
.ollmmmmmmmm
.olmmkkkmmmm
.olmkkWkkmmm
.olmkkkkkmmm
.olmkkkkkmmm
.olmmkkkmmmm
.olmpmmmmmkk
.olmmmmmmkkk
.olmmmmmmkrr
.olmmmmmmmkk
.olmmmmmmmmm
.ollmmmmmmmm
.oolmmmmmmmm
..olmmmmmmmm
.olmmmmmmmmm
.ommdmmmdmmm
.omd.omd.omd
.oo...o...oo`,
  mimic: `
............
............
...ooooooooo
..ollllllyYy
.olmmmmmmyYy
.olmmmmmmyYy
.ommdddddyYy
.oyyyyyyyyYY
.okkkkkkkkkk
.okwkkwkkwkk
.okwwkwwkwwk
.okkIIkkkkkk
.okIWEIkkkkk
.okIEEIkkkkk
.okkIIkkkkrr
.okwwkwwkrrr
.okwkkwkkrrr
.oyyyyyyyrrR
.olmmmmmmrRr
.ommmmmmmrrr
.ommdmmmmorr
.ommdmmmmyoo
.oddddddddyY
.ooooooooooo`,
  spore: `
............
...........o
.........ool
.......oollm
......ollmmm
.....olmmwmm
....olmmwwwm
....ommmmwmm
...olmmmmmmm
..olmwwmmmmm
..ommwwmmmdd
.olmmmmmmmmm
.oddddmmmddd
..oooooddddd
....occooooo
....occccccc
....ocCCCccc
....ocWEEccc
....ocEEEccc
....opccccck
....occccccc
...oocccccCC
..occoccccCC
..ooooCCCCCC`,
  boss: `
..o.........
.oyo........
.oyyo....o.o
..oyyo..oyoy
..oYyyoooyyy
...oYyyoyyyr
....oYooYYYY
....oommmmmm
...ommmmmmmm
..ommddmmmmm
..omddddddmm
..ommddkkddm
..ommmkIIkdd
.ooommkIWkmm
omomdmmkkmmd
.omomdmmmmdd
..oommdmmmmm
...omkkkkkkk
...omwkwkkwk
...omkkkrrrr
....omwkwkkw
..ooodmmmmmm
.ommdoodddmm
omddmmmoyyyy`,
};

/** строка, столбец, цвет */
const SPOTS: Record<string, [number, number, string][]> = {
  // повязка на глазу с ремешком
  hunter: [
    [7, 18, 'k'], [8, 17, 'k'], [8, 16, 'k'], [8, 15, 'k'], [8, 14, 'k'], [9, 14, 'k'], [9, 15, 'k'], [9, 16, 'k'], [10, 14, 'k'], [10, 15, 'k'], [10, 16, 'k'], [11, 15, 'k'],
    [6, 12, 'k'], [7, 13, 'k'],
  ],
  // микрофон гарнитуры
  pilot: [[15, 4, 'g'], [16, 4, 'g'], [16, 5, 'g'], [17, 6, 'g'], [17, 7, 'k']],
  // шрам
  boss: [[10, 17, 'r'], [11, 18, 'r'], [9, 16, 'r']],
};

const FIXED: Record<string, string> = {
  o: '#120b22',
  w: '#fdf8ff', W: '#ffffff',
  k: '#170f2b', E: '#170f2b', q: '#2c2352',
  g: '#a49dc0', G: '#4c4570',
  s: '#ffd2ae', S: '#e5a583',
  t: '#b0714c', T: '#8a5238',
  h: '#6b4130', H: '#452619',
  c: '#ffe8cb', C: '#cfa878',
  v: '#cfd6b8', V: '#98a386',
  y: '#ffd069', Y: '#cf8f33',
  r: '#ff5f74', R: '#b02a45',
  b: '#8fe8ff', B: '#2f78c4',
  n: '#86c76a', N: '#3f7a4c',
  p: '#ff9cc2',
};

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** a, на долю k разбавленный цветом b */
export const mix = (a: string, b: string, k: number) => {
  const to = parts(b);
  return '#' + parts(a).map((v, i) => Math.round(v + (to[i] - v) * k).toString(16).padStart(2, '0')).join('');
};

const isEye = (c?: string) => c === 'E' || c === 'W' || c === 'I';

/** Полный рисунок 24×24. Блик в глазах везде с одной стороны: оба глаза смотрят вместе. */
function grid(id: string) {
  const g = SPRITES[id].trim().split('\n').map((r) => [...r, ...[...r].reverse()]);
  for (const r of g)
    for (let x = 12; x < 23; x++)
      if (r[x] === 'E' && r[x + 1] === 'W') {
        let from = x;
        while (from > 12 && r[from - 1] === 'E') from--;
        [r[from], r[x + 1]] = ['W', 'E'];
      }
  for (const [y, x, c] of SPOTS[id] ?? []) g[y][x] = c;
  return g;
}

/** готовая картинка по ключу: один и тот же герой рисуется один раз */
const cache = new Map<string, string>();
export const cached = (key: string, make: () => string) => {
  let url = cache.get(key);
  if (!url) {
    url = make();
    cache.set(key, url);
    if (cache.size > 400) cache.delete(cache.keys().next().value!);
  }
  return url;
};

/** Рисует size×size точек картинкой data: вчетверо крупнее — в любом размере на странице точки остаются ровными. */
export function paint(size: number, draw: (dot: (x: number, y: number, color: string) => void) => void) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size * 4;
  const g = cv.getContext('2d')!;
  draw((x, y, color) => {
    g.fillStyle = color;
    g.fillRect(x * 4, y * 4, 4, 4);
  });
  return cv.toDataURL();
}

export const isSprite = (avatar?: string) => typeof SPRITES[avatar ?? ''] === 'string';

/** Герой картинкой data:. closed — кадр с закрытыми глазами. */
export function spriteUrl(id: string, color: string, closed = false) {
  return cached(`${id}|${color}|${closed}`, () =>
    paint(24, (dot) => {
      const colors: Record<string, string> = {
        ...FIXED,
        m: color,
        l: mix(color, '#ffffff', 0.42),
        d: mix(color, '#2a1650', 0.36),
        I: mix(color, '#ffffff', 0.3),
      };
      const px = grid(id);
      px.forEach((row, y) =>
        row.forEach((c, x) => {
          if (c === '.') return;
          // веко — цветом соседа слева, нижний ряд глаза — чёрточка
          if (closed && isEye(c)) c = isEye(px[y + 1]?.[x]) ? (row.slice(0, x).reverse().find((n) => !isEye(n)) ?? 'm') : 'k';
          dot(x, y, colors[c]);
        }),
      );
    }),
  );
}

/** Верхняя строка героя посередине: на неё садится корона. */
export const headTop = (id: string) => (isSprite(id) ? grid(id).findIndex((r) => r[11] !== '.') : 0);
