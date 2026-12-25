import { test, expect } from '@playwright/test';

// Два независимых клиента. Управляем временем и событиями плеера без сети и рекламы.
async function setup(page, name) {
  await page.route('https://**', (route) => route.abort());
  await page.addInitScript((name) => {
    localStorage.setItem('synckal:name', name);
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        window.socket = this;
        this.addEventListener('message', (e) => {
          if (window.dropAck && JSON.parse(e.data).t === 'ack') {
            window.dropAck = false;
            e.stopImmediatePropagation();
            this.close();
          }
        });
      }
    };
    window.YT = {
      Player: class {
        state = -1;
        pos = 0;
        at = Date.now();
        rate = 1;
        constructor(el, { events, playerVars }) {
          this.controls = playerVars.controls;
          window.player = this;
          this.events = events;
          setTimeout(events.onReady, 0);
        }
        change(state, pos = this.getCurrentTime()) {
          this.pos = pos;
          this.at = Date.now();
          this.state = state;
          this.events.onStateChange({ data: state, target: this });
        }
        loadVideoById(v) {
          this.id = v.videoId;
          this.started = Date.now();
          this.change(1, v.startSeconds ?? (this.isLive() ? 597 : 0));
        }
        cueVideoById(v) {
          this.id = v.videoId;
          this.change(5, v.startSeconds);
        }
        playVideo() {
          this.change(1);
        }
        pauseVideo() {
          this.change(2);
        }
        stopVideo() {
          this.change(-1);
        }
        seekTo(pos) {
          this.change(this.state, pos);
        }
        isLive() {
          return this.id === 'livechannel';
        }
        getVideoData() {
          return { video_id: this.id, isLive: this.isLive() };
        }
        getDuration() {
          return this.isLive() ? 600 + (Date.now() - this.started) / 1000 : 120;
        }
        getPlayerState() {
          return this.state;
        }
        getCurrentTime() {
          return this.pos + (this.state === 1 ? ((Date.now() - this.at) / 1000) * this.rate : 0);
        }
        getPlaybackRate() {
          return this.rate;
        }
        setPlaybackRate(rate) {
          this.change(this.state);
          this.rate = rate;
        }
        getVideoLoadedFraction() {
          return 1;
        }
        setVolume() {}
        mute() {}
        unMute() {}
        destroy() {}
        unloadModule() {}
        loadModule() {}
      },
    };
  }, name);
}
async function add(page, id) {
  const field = page.getByLabel('Ссылка на видео YouTube');
  await field.fill(id);
  await field.press('Enter');
  await expect(field).toHaveValue('');
}
test('приглашение, синхронизация, переподключение и переход', async ({ page, browser }) => {
  const guest = await browser.newPage();
  await setup(page, 'Анна');
  await setup(guest, 'Борис');
  await guest.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(page.locator('.room')).toBeVisible();
  await guest.goto(page.url());
  await expect(guest.locator('.room')).toBeVisible();
  await add(page, 'aaaaaaaaaaa');
  await guest.waitForFunction(() => window.player?.id === 'aaaaaaaaaaa');
  const reveal = guest.locator('.pl-reveal');
  await expect(reveal).toBeVisible();
  await expect(page.locator('.pl-reveal')).toHaveCount(0);
  await expect(reveal).toHaveCount(0);
  await add(page, 'bbbbbbbbbbb');
  await expect(guest.locator('.feed-tab em')).toHaveText('1');
  // Выбор качества локален даже у гостя, размеры плеера остаются прежними.
  const quality = guest.getByRole('button', { name: /Качество YouTube/ });
  const before = await guest.locator('.pl').boundingBox();
  expect(await guest.evaluate(() => window.player.controls)).toBe(1);
  await quality.click();
  await expect(guest.locator('.pl-shield')).toBeHidden();
  await expect(guest.locator('.pl-yt')).not.toHaveAttribute('inert');
  expect(await guest.locator('.pl').boundingBox()).toEqual(before);
  await guest.evaluate(() => window.player.events.onPlaybackQualityChange({ data: 'hd2160' }));
  await expect(guest.locator('.pl-resolution')).toContainText('4K');
  await expect(page.locator('.pl-settings')).toHaveCount(0);
  await guest.getByRole('button', { name: 'Готово' }).click();
  await expect(quality).toHaveText('4K');
  await expect(guest.locator('.pl-shield')).toBeVisible();
  expect(await guest.locator('.pl').boundingBox()).toEqual(before);
  await page.getByLabel('Пауза', { exact: true }).click();
  await guest.waitForFunction(() => window.player.state === 2);
  await page.keyboard.press('ArrowRight');
  // Проверяем обе позиции в одном замере после применения перемотки обоими плеерами.
  let pausedDrift;
  await expect.poll(async () => {
    const [a, b] = await Promise.all([page, guest].map((p) =>
      p.evaluate(() => window.player.state === 2 ? window.player.getCurrentTime() : -1),
    ));
    pausedDrift = Math.abs(a - b);
    return Math.min(a, b) >= 5 ? pausedDrift : Infinity;
  }, { timeout: 2000 }).toBeLessThan(0.2);
  const ms = await guest.evaluate(
    () =>
      new Promise((resolve) => {
        const start = performance.now(),
          prev = window.socket;
        prev.close();
        const tick = setInterval(() => {
          if (window.socket !== prev && window.socket.readyState === 1 && !document.querySelector('.room-warn')) {
            clearInterval(tick);
            resolve(Math.round(performance.now() - start));
          }
        }, 10);
      }),
  );
  console.log({ pausedDrift, reconnectMs: ms });
  await page.getByLabel('Играть', { exact: true }).click();
  await guest.waitForFunction(() => window.player.state === 1);
  await expect(reveal).toHaveCount(0);
  await quality.click();
  await page.locator('.q-modes button').filter({ hasText: 'Скип' }).click();
  await guest.waitForFunction(() => window.player.id === 'bbbbbbbbbbb');
  await expect(reveal).toBeVisible();
  await expect(reveal).toHaveCount(0);
  await expect(quality).toHaveText('Качество');
  await expect(guest.locator('.pl-settings')).toHaveCount(0);
  await guest.close();
});

test('комната создаётся с главной в один клик, видимость меняется в настройках', async ({ page }) => {
  await setup(page, 'Аня');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Создать комнату' })).toBeVisible();
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await page.getByLabel('Настройки комнаты').click();
  const listed = page.getByLabel('Показывать комнату на главной');
  await expect(listed).toBeChecked();
  const id = page.url().split('/').at(-1);
  const visible = async () => (await (await page.request.get('/api/rooms')).json()).rooms.some((r) => r.id === id);
  expect(await visible()).toBe(true);
  await page.getByText('Показывать комнату на главной', { exact: true }).click();
  await expect(listed).not.toBeChecked();
  expect(await visible()).toBe(false);
});

test('ошибка списка, повтор, старая ссылка и скрытая комната', async ({ page }) => {
  await setup(page, 'Анна');
  await page.route('**/api/rooms', (r) => r.abort(), { times: 1 });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Не удалось');
  await page.getByText('Повторить').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.goto('/r/oldroom');
  await expect(page.getByRole('heading', { name: 'Комната больше не существует' })).toBeVisible();
  await page.getByText('Создать новую').click();
  await page.getByLabel('Настройки комнаты').click();
  await expect(page.getByLabel('Показывать комнату на главной')).not.toBeChecked();
  const id = page.url().split('/').at(-1);
  expect((await (await page.request.get('/api/rooms')).json()).rooms.some((r) => r.id === id)).toBe(false);
});

test('мобильная очередь без импорта и перестановка видео', async ({ browser, baseURL }, testInfo) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true });
  await setup(page, 'Анна');
  await page.goto('/');
  await expect(page.locator('.hero-cta > button')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.hero-cta select')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('home.png') });
  await page.getByText('Создать комнату').click();
  await page.getByText('Вставить ссылку').click();
  await expect(page.locator('#add-url')).toBeFocused();
  await expect(page.locator('.pl-bar select')).toHaveCount(0);
  await expect(page.locator('.pl-row').getByRole('button', { name: 'Пропустить' })).toHaveCount(0);
  const fits = await page.locator('.pl-row').evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(fits).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('empty.png') });
  await expect(page.getByText('Импорт', { exact: true })).toHaveCount(0);
  for (const id of ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd']) await add(page, id);
  await expect(page.locator('.feed-tab em')).toHaveText('3');
  await page.getByRole('tab', { name: /Очередь/ }).click();
  const titles = page.locator('.q-title');
  await expect(titles.nth(2)).toHaveText('ddddddddddd');
  await page.getByLabel('Выше', { exact: true }).nth(2).click();
  await expect(titles.nth(1)).toHaveText('ddddddddddd');
  await page.screenshot({ path: testInfo.outputPath('queue.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.close();
});

test('при обрыве связи остаются черновики, после возврата подтверждения не дублируются', async ({ page }) => {
  await setup(page, 'Саша');
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  const draft = page.getByLabel('Сообщение в чат');
  const link = page.locator('#add-url');
  await draft.fill('Привет!');
  await link.fill('aaaaaaaaaaa');
  await page.evaluate(() => window.socket.close());
  await expect(page.locator('.room-warn')).toBeVisible();
  await expect(page.getByLabel('Отправить', { exact: true })).toBeDisabled();
  await expect(page.locator('.room-warn')).toHaveCount(0);
  await expect(draft).toHaveValue('Привет!');
  await expect(link).toHaveValue('aaaaaaaaaaa');
  await page.evaluate(() => {
    window.dropAck = true;
  });
  await draft.press('Enter');
  await expect(page.locator('.room-warn')).toBeVisible();
  await expect(page.locator('.room-warn')).toHaveCount(0);
  await page.evaluate(() => {
    window.dropAck = true;
  });
  await link.press('Enter');
  await expect(draft).toHaveValue('');
  await expect(link).toHaveValue('');
  await expect(page.locator('.msg-text').filter({ hasText: 'Привет!' })).toHaveCount(1);
  await expect(page.locator('.now-title')).toHaveText('aaaaaaaaaaa');
  await expect(page.locator('.feed-tab em')).toHaveText('0');
});

test('после ухода ведущего зритель завершает текущий ролик без второго пропуска', async ({ page, browser }) => {
  const guest = await browser.newPage();
  await setup(page, 'Анна');
  await setup(guest, 'Борис');
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  await expect(page.locator('.room')).toBeVisible();
  await page.getByLabel('Настройки комнаты').click();
  await page.locator('.tgl').first().click();
  await expect(page.getByLabel('Управлять плеером и очередью могут все')).not.toBeChecked();
  await guest.goto(page.url());
  await expect(guest.locator('#add-url')).toBeDisabled();
  for (const id of ['https://youtu.be/aaaaaaaaaaa?t=119', 'bbbbbbbbbbb', 'ccccccccccc']) await add(page, id);
  await expect(guest.locator('.feed-tab em')).toHaveText('2');
  await guest.waitForFunction(() => window.player?.id === 'aaaaaaaaaaa');
  await guest.evaluate(() => window.player.change(0, 120));
  await expect(guest.locator('.now-title')).toHaveText('aaaaaaaaaaa');
  await page.close();
  await expect(guest.locator('.now-title')).toHaveText('bbbbbbbbbbb');
  await expect(guest.locator('.feed-tab em')).toHaveText('1');
  await guest.close();
});

test('заставка, приглашение и переход из полноэкранного режима к ссылке', async ({ page }) => {
  await setup(page, 'Аня');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async (value) => { window.inviteLink = value; };
  });
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  const empty = page.locator('.pl-empty');
  await empty.getByRole('button', { name: 'Пригласить друга' }).click();
  await expect(empty.getByText('Скопировано')).toBeVisible();
  expect(await page.evaluate(() => window.inviteLink)).toBe(page.url());

  await page.getByLabel('Во весь экран').click();
  await expect(page.getByLabel('Выйти из полноэкранного режима')).toBeVisible();
  await expect(page.locator('.pl.is-full')).toBeVisible();
  await empty.locator('.glitch').hover();
  await expect(empty.locator('canvas.scatter')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(empty.locator('canvas.scatter')).toHaveCount(0);
  await empty.getByText('Вставить ссылку').click();
  await expect(page.locator('#add-url')).toBeFocused();
  await add(page, 'aaaaaaaaaaa');
  await expect(empty).toHaveCount(0);
});

test('на узком экране без анимации кнопки заставки помещаются в один ряд', async ({ page }) => {
  await setup(page, 'Аня');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  const empty = page.locator('.pl-empty');
  await empty.locator('.glitch').hover();
  await expect(empty.locator('canvas.scatter')).toHaveCount(0);
  await expect(empty.getByRole('button')).toHaveCount(2);
  const box = await empty.boundingBox();
  const link = await empty.getByText('Вставить ссылку').boundingBox();
  const invite = await empty.getByText('Пригласить друга').boundingBox();
  expect(link.y).toBe(invite.y);
  expect(link.height).toBe(invite.height);
  expect(link.x).toBeGreaterThanOrEqual(box.x);
  expect(invite.x + invite.width).toBeLessThanOrEqual(box.x + box.width);
});

test('создание, вход по приглашению и роспуск у обоих участников', async ({ page, browser }) => {
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const client of [page, guest]) {
    await setup(client, client === page ? 'Анна' : 'Борис');
    await client.emulateMedia({ reducedMotion: 'no-preference' });
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(page.locator('.room-arrival[data-mode="create"]')).toBeVisible();
  await expect(page.locator('.room')).toBeVisible();
  await guest.goto(page.url());
  await expect(guest.locator('.room-arrival[data-mode="join"] canvas')).toBeInViewport({ ratio: 0.95 });
  await expect(guest.locator('.room')).toBeVisible();
  await guest.locator('.logo').click();
  await expect(guest.locator('.room-arrival[data-mode="leave"] canvas')).toBeInViewport();
  await expect(guest.locator('.home')).toBeVisible();
  await guest.goBack();
  await expect(guest.locator('.room-arrival[data-mode="join"]')).toBeVisible();
  await expect(guest.locator('.room')).toBeVisible();
  await page.getByLabel('Настройки комнаты').click();
  await page.getByText('Распустить комнату').click();
  await page.getByText('Точно? Все выйдут').click();
  for (const client of [page, guest]) {
    await expect(client.locator('.farewell canvas')).toBeVisible();
    await expect(client.getByRole('heading', { name: 'Комнату распустили' })).toBeVisible();
    await client.getByText('На главную', { exact: true }).click();
    await expect(client.locator('.home')).toBeVisible();
    await expect(client.locator('.room-arrival')).toHaveCount(0);
  }
  await guest.close();
});

test('YouTube Live по обычной ссылке, общая пауза, возврат к эфиру и окончание', async ({ page, browser }) => {
  const guest = await browser.newPage({ viewport: { width: 320, height: 700 }, reducedMotion: 'reduce' });
  await setup(page, 'Аня');
  await setup(guest, 'Борис');
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  await expect(page.locator('.room')).toBeVisible();
  await add(page, 'https://www.youtube.com/watch?v=livechannel');
  await expect(page.locator('.pl-live')).toContainText('LIVE');
  await guest.goto(page.url());
  await expect(guest.locator('.pl-live')).toContainText('≈');
  await expect(guest.getByText('Вернуться в эфир')).toBeInViewport({ ratio: 1 });
  await expect(guest.getByLabel('Перемотка')).toHaveCount(0);
  await add(page, 'https://youtube.com/live/aaaaaaaaaaa');
  await add(page, 'bbbbbbbbbbb');
  await page.getByLabel('Пауза', { exact: true }).click();
  await guest.waitForFunction(() => window.player.state === 2);
  await page.getByText('Вернуться в эфир').click();
  await guest.waitForFunction(() => window.player.state === 1);
  await guest.evaluate(() => window.player.seekTo(20));
  await page.getByText('Вернуться в эфир').click();
  await guest.waitForFunction(() => window.player.getCurrentTime() > 590);
  await Promise.all([guest, page].map((p) => p.evaluate(() => window.player.change(0))));
  await guest.waitForFunction(() => window.player.id === 'aaaaaaaaaaa');
  await expect(page.getByLabel('Перемотка')).toBeVisible();
  await expect(page.locator('.pl-live')).toHaveCount(0);
  await guest.close();
});

test('черновик чата сохраняется при переходе в пустую очередь', async ({ page }) => {
  await setup(page, 'Алиса');
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  const field = page.getByLabel('Сообщение в чат');
  await expect(page.locator('.chat .feed-empty')).toHaveCount(0);
  const checkBackground = async (color) => {
    await expect.poll(() => page.locator('.feed').evaluate(
      el => getComputedStyle(el, '::after').backgroundColor
    )).toBe(color);
  };
  await checkBackground('rgb(21, 19, 33)');
  await field.fill('Всем привет!');
  await page.getByRole('button', { name: 'Смайлики' }).click();
  await page.getByRole('button', { name: '🍿' }).click();
  await expect(field).toBeFocused();
  await expect(page.locator('.msg-text')).toHaveCount(0);
  await page.getByRole('tab', { name: /Очередь/ }).click();
  await checkBackground('rgb(21, 19, 33)');
  await expect(page.locator('.q .feed-empty')).toHaveText('Очередь пуста');
  await expect(page.locator('.q .feed-empty button, .q .feed-empty svg')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Чат' }).click();
  await expect(field).toHaveValue('Всем привет!🍿');
  await field.press('Enter');
  await expect(page.locator('.msg-text')).toHaveText('Всем привет!🍿');
  await expect(page.locator('.chat .feed-empty')).toHaveCount(0);
  await checkBackground('rgb(16, 15, 25)');
  await page.getByRole('tab', { name: /Очередь/ }).click();
  await checkBackground('rgb(16, 15, 25)');
});

test('плеер и чат занимают экран от ноутбука до 4K, поля равные', async ({ page }) => {
  await setup(page, 'Алиса');
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  await expect(page.locator('.feed')).toBeVisible();
  for (const [width, height] of [[1366, 768], [1920, 1080], [2560, 1440], [3840, 2160]]) {
    await page.setViewportSize({ width, height });
    const video = await page.locator('.pl-screen').boundingBox();
    const feed = await page.locator('.feed').boundingBox();
    expect(video.x).toBeGreaterThanOrEqual(20);
    expect(video.width / video.height).toBeCloseTo(16 / 9, 2);
    // пустые поля по бокам — не больше десятой части экрана
    expect(video.x).toBeLessThan(width / 10);
    expect(feed.width).toBeGreaterThan(380);
    expect(feed.width).toBeLessThanOrEqual(640);
    expect(feed.x).toBeGreaterThan(video.x + video.width);
    expect(width - feed.x - feed.width).toBeCloseTo(video.x, 0);
    expect(feed.y + feed.height).toBeLessThanOrEqual(height);
    await expect(page.locator('.pl-bar')).toBeInViewport({ ratio: 1 });
  }
});

test('на телефоне боком видео с кнопками помещается под шапкой, на вертикальном мониторе чат доходит до низа', async ({ page }) => {
  await setup(page, 'Алиса');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  const create = page.getByText('Создать комнату');
  await expect(create).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.join')).toBeInViewport({ ratio: 1 });
  await create.click();
  await expect(page.locator('.feed')).toBeVisible();
  expect((await page.locator('.pl').boundingBox()).height).toBeLessThanOrEqual(390 - 48);
  await page.setViewportSize({ width: 1080, height: 1840 });
  const side = await page.locator('.room-side').boundingBox();
  expect(side.y + side.height).toBeGreaterThan(1840 - 40);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1840);
});

test('горячие клавиши работают после щелчка по громкости и с Caps Lock', async ({ page }) => {
  await setup(page, 'Алиса');
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  await add(page, 'aaaaaaaaaaa');
  await expect(page.getByLabel('Пауза', { exact: true })).toBeVisible();
  await page.getByLabel('Громкость').click();
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Играть', { exact: true })).toBeVisible();
  await page.keyboard.press('K');
  await expect(page.getByLabel('Пауза', { exact: true })).toBeVisible();
  // стрелки на ползунке остаются громкостью и не перематывают комнату
  const volume = Number(await page.getByLabel('Громкость').inputValue());
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Громкость')).toHaveValue(String(volume + 1));
});

test('дальняя перемотка не откатывается при устаревшем времени YouTube', async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    await setup(page, 'Анна');
    await setup(guest, 'Борис');
    await page.goto('/');
    await page.getByText('Создать комнату').click();
    await expect(page.locator('.room')).toBeVisible();
    await guest.goto(page.url());
    await expect(guest.locator('.room')).toBeVisible();
    await add(page, 'aaaaaaaaaaa');
    await guest.waitForFunction(() => window.player?.id === 'aaaaaaaaaaa');
    const slider = page.getByLabel('Перемотка');
    await expect(slider).toHaveAttribute('max', '120');
    await page.evaluate(() => {
      const p = window.player;
      p.seeks = [];
      p.seekTo = pos => {
        p.seeks.push(pos);
        p.change(3, pos);
      };
    });
    const box = await slider.boundingBox();
    await slider.click({ position: { x: box.width * 0.8, y: box.height / 2 } });
    const position = () => slider.evaluate(el => Number(el.value));
    await expect.poll(position).toBeGreaterThan(90);
    await guest.waitForFunction(() => window.player.getCurrentTime() > 90);
    // При загрузке iframe сначала показал цель, затем снова отдал старое время.
    await page.waitForTimeout(3100);
    await page.evaluate(() => window.player.change(3, 4));
    await page.waitForTimeout(500);
    expect(await position()).toBeGreaterThan(90);
    await page.getByRole('button', { name: 'Пауза', exact: true }).click();
    await guest.waitForFunction(() => window.player.state === 2);
    expect(await guest.evaluate(() => window.player.getCurrentTime())).toBeGreaterThan(90);
    expect(await page.evaluate(() => window.player.seeks)).toHaveLength(1);

    // Новая перемотка назад важнее незавершённой. Первую команду iframe игнорирует.
    await page.evaluate(() => {
      const p = window.player;
      p.change(2, p.seeks[0]);
      p.seekTo = pos => {
        p.seeks.push(pos);
        if (p.seeks.length > 2) p.change(2, pos);
      };
    });
    await slider.click({ position: { x: box.width * 0.2, y: box.height / 2 } });
    await expect.poll(position).toBeLessThan(30);
    await page.waitForFunction(() => window.player.getCurrentTime() < 30, null, { timeout: 5000 });
    await guest.waitForFunction(() => window.player.getCurrentTime() < 30);
    expect(await page.evaluate(() => window.player.seeks)).toHaveLength(3);
  } finally {
    await guest.close();
  }
});

test('после перемотки клик в поле ссылки не возвращает старое время', async ({ page }) => {
  await setup(page, 'Анна');
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  await add(page, 'aaaaaaaaaaa');
  const slider = page.getByLabel('Перемотка');
  await expect(slider).toHaveAttribute('max', '120');
  await page.evaluate(() => {
    const send = window.socket.send.bind(window.socket);
    window.commands = [];
    window.socket.send = msg => {
      if (JSON.parse(msg).t === 'seek') window.commands.push(JSON.parse(msg).pos);
      send(msg);
    };
  });
  await slider.click();
  // Chromium может доставить завершающий change уже после pointerup.
  await slider.evaluate(el => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '59.9');
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => slider.evaluate(el => Number(el.value))).toBeGreaterThan(62);
  await page.getByLabel('Ссылка на видео YouTube').focus();
  await expect(slider).not.toBeFocused();
  expect(await page.evaluate(() => window.commands)).toHaveLength(1);
  await slider.press('ArrowRight');
  await expect.poll(() => page.evaluate(() => window.commands.length)).toBe(2);
});

test('зависание у зрителя не откатывает комнату, повтор ограничен и работает локально', async ({ page, browser }) => {
  test.setTimeout(40000);
  const guest = await browser.newPage();
  try {
    await setup(page, 'Анна');
    await setup(guest, 'Борис');
    await page.goto('/');
    await page.getByText('Создать комнату').click();
    await expect(page.locator('.room')).toBeVisible();
    await guest.goto(page.url());
    await expect(guest.locator('.room')).toBeVisible();
    await add(page, 'aaaaaaaaaaa');
    await guest.waitForFunction(() => window.player?.id === 'aaaaaaaaaaa');
    await guest.evaluate(() => {
      const p = window.player;
      window.oldPlayer = p;
      p.seeks = [];
      p.seekTo = pos => {
        p.seeks.push(pos);
        p.change(3, 1);
      };
    });
    const slider = page.getByLabel('Перемотка');
    await expect(slider).toHaveAttribute('max', '120');
    await slider.click();
    const retry = guest.getByRole('button', { name: 'Повторить у меня' });
    await expect(retry).toBeVisible({ timeout: 20000 });
    const seeks = await guest.evaluate(() => window.player.seeks);
    expect(seeks).toHaveLength(2);
    expect(seeks[1] - seeks[0]).toBeGreaterThan(7);
    expect(await guest.getByLabel('Перемотка').evaluate(el => Number(el.value))).toBeGreaterThan(65);
    await retry.click();
    await guest.waitForFunction(() => window.player !== window.oldPlayer && window.player.state === 1);
    await guest.evaluate(() => window.oldPlayer.events.onError({ data: 5 }));
    await expect(guest.locator('.pl-msg')).toHaveCount(0);
    const [hostPos, guestPos] = await Promise.all([page, guest].map(p => p.evaluate(() => window.player.getCurrentTime())));
    expect(hostPos).toBeGreaterThan(74);
    expect(Math.abs(hostPos - guestPos)).toBeLessThan(1);
  } finally {
    await guest.close();
  }
});

test('после долгой буферизации зритель сам догоняет комнату', async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    await setup(page, 'Анна');
    await setup(guest, 'Борис');
    await page.goto('/');
    await page.getByText('Создать комнату').click();
    await expect(page.locator('.room')).toBeVisible();
    await guest.goto(page.url());
    await expect(guest.locator('.room')).toBeVisible();
    await add(page, 'aaaaaaaaaaa');
    await guest.waitForFunction(() => window.player?.id === 'aaaaaaaaaaa');
    await guest.evaluate(() => {
      const p = window.player;
      p.seeks = [];
      p.seekTo = pos => {
        p.seeks.push(pos);
        if (p.seeks.length === 1) p.change(3, pos);
        else p.change(1, pos);
      };
    });
    const slider = page.getByLabel('Перемотка');
    await expect(slider).toHaveAttribute('max', '120');
    await slider.click();
    await guest.waitForFunction(() => window.player.seeks.length === 2, null, { timeout: 12000 });
    await guest.waitForFunction(() => window.player.getCurrentTime() > 70);
    const [a, b] = await Promise.all([page, guest].map(p => p.evaluate(() => window.player.getCurrentTime())));
    expect(Math.abs(a - b)).toBeLessThan(0.75);
    expect(await guest.evaluate(() => window.player.seeks)).toHaveLength(2);
    await expect(guest.locator('.pl-msg, .pl-wait')).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test('CC и клавиша C оставляют нижнюю границу YouTube в кадре вместе с субтитрами', async ({ page }) => {
  await setup(page, 'Анна');
  await page.goto('/');
  await page.getByText('Создать комнату').click();
  await add(page, 'aaaaaaaaaaa');
  const cc = page.locator('.pl-cc');
  const frame = page.locator('.pl-yt');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(cc).toHaveAttribute('aria-pressed', 'false');
    await cc.click();
    await expect(cc).toHaveAttribute('aria-pressed', 'true');
    await expect(frame).toHaveCSS('bottom', '0px');
    await expect(frame).toHaveCSS('top', '0px');
    await page.keyboard.press('c');
    await expect(cc).toHaveAttribute('aria-pressed', 'false');
    await expect(frame).not.toHaveCSS('bottom', '0px');
  }
});

test('подсветка следует за раскадровкой и приглушается на паузе', async ({ page }) => {
  await setup(page, 'Анна');
  const url = 'https://i.ytimg.com/test.jpg';
  await page.route('**/api/video/aaaaaaaaaaa', route => route.fulfill({ json: {
    likes: null, dislikes: null, views: null, chapters: [], storyboard: { url, w: 160, h: 90, count: 2, cols: 2, rows: 1, interval: 10000 },
  } }));
  await page.route(url, route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="90"><path fill="#03afff" d="M0 0h160v90H0z"/><path fill="#ff5268" d="M160 0h160v90H160z"/></svg>',
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(page.locator('.room')).toBeVisible();
  await expect(page.locator('.pl-light')).toHaveCount(0);
  await add(page, 'aaaaaaaaaaa');
  const light = page.locator('.pl-light');
  await expect(light).toHaveClass(/active/);
  await expect(light.locator('canvas:first-child')).toHaveClass('lit');
  const brightness = () => light.evaluate(el => Number(getComputedStyle(el).opacity));
  const active = await brightness();
  await page.getByLabel('Пауза', { exact: true }).click();
  await expect(light).not.toHaveClass(/active/);
  expect(await brightness()).toBeLessThan(active);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(light.locator('canvas:last-child')).toHaveClass('lit');
  await page.getByLabel('Играть', { exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(light).toHaveClass(/active/);
  expect(await light.boundingBox()).toEqual(await page.locator('.pl').boundingBox());
});

test('подсветка переживает сбой одного листа раскадровки', async ({ page }) => {
  await setup(page, 'Анна');
  await page.route('**/api/video/aaaaaaaaaaa', route => route.fulfill({ json: {
    likes: null, dislikes: null, views: null, chapters: [], storyboard: { url: 'https://i.ytimg.com/sheet$M.jpg', w: 160, h: 90, count: 2, cols: 1, rows: 1, interval: 10000 },
  } }));
  await page.route('https://i.ytimg.com/sheet0.jpg', route => route.abort());
  await page.route('https://i.ytimg.com/sheet1.jpg', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><path fill="#ff5268" d="M0 0h160v90H0z"/></svg>',
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(page.locator('.room')).toBeVisible();
  const failed = page.waitForEvent('requestfailed', r => r.url().endsWith('sheet0.jpg'));
  await add(page, 'aaaaaaaaaaa');
  await failed;
  await page.getByLabel('Пауза', { exact: true }).click();
  const next = page.waitForResponse('https://i.ytimg.com/sheet1.jpg');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await next;
  await expect(page.locator('.pl-light canvas.lit')).toHaveCount(1);
});
