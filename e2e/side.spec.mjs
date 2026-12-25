import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const { avatars } = JSON.parse(readFileSync('server/profile.json', 'utf8'));

// Правая колонка: диван, профиль, карточка участника, настройки. Плеер здесь не нужен — сеть закрыта.
async function enter(browser, name, url, options = {}) {
  const page = await browser.newPage(options);
  await page.route('https://**', (route) => route.abort());
  await page.addInitScript((name) => name && localStorage.setItem('synckal:name', localStorage.getItem('synckal:name') ?? name), name);
  if (url) await page.goto(url);
  else {
    await page.goto('/');
    await page.getByRole('button', { name: 'Создать комнату' }).click();
  }
  if (name) await expect(page.locator('.couch')).toBeVisible();
  return page;
}

test('профиль: кот, ник и статус сразу видны гостю и сохраняются после перезагрузки', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  const guest = await enter(browser, 'Борис', page.url());
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Мой профиль' });
  await sheet.getByRole('radio', { name: avatars.glare.alt }).check();
  await expect(sheet.getByRole('radio')).toHaveCount(15);
  await expect(sheet.getByRole('radio', { name: /Кот-крик|Хихик|Пепе|Цвет/ })).toHaveCount(0);
  const seat = guest.getByRole('button', { name: 'Профиль: Анна' });
  await expect(seat.locator('.seat-body img').first()).toHaveAttribute('src', await sheet.locator('.me-ava img').getAttribute('src'));
  await sheet.getByRole('button', { name: '🍿 жую попкорн' }).click();
  await expect(seat.locator('.seat-mood')).toHaveText('🍿');
  const name = sheet.getByLabel('Ник', { exact: true });
  await name.fill('   ');
  await name.press('Enter');
  await expect(name).toHaveValue('Анна');
  // недопечатанный ник не теряется, даже если просто закрыть окно
  await name.fill('Аннушка');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Мой профиль', exact: true })).toBeFocused();
  await expect(guest.getByRole('button', { name: 'Профиль: Аннушка' })).toBeVisible();
  await guest.getByRole('button', { name: 'Профиль: Аннушка' }).click();
  await expect(guest.getByRole('dialog', { name: 'Профиль' })).toContainText('жую попкорн');
  await expect(guest.getByRole('dialog').getByText('Выгнать')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.seat.is-me')).toContainText('Аннушка');
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await expect(sheet.getByRole('radio', { name: avatars.glare.alt })).toBeChecked();
  await page.close();
  await guest.close();
});

test('кубик: сначала ники героя, потом случайные; крестик убирает статус', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  const { names } = avatars.pong;
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await page.getByRole('radio', { name: avatars.pong.alt }).check();
  const name = page.getByLabel('Ник', { exact: true });
  const dice = page.getByRole('button', { name: 'Случайный ник' });
  for (const nick of names) {
    await dice.click();
    await expect(name).toHaveValue(nick);
  }
  await dice.click();
  const last = await name.inputValue();
  expect([...names, 'Анна', '']).not.toContain(last);
  await expect(page.locator('.seat.is-me .seat-name')).toHaveText(last);
  await page.getByRole('button', { name: '☕ за чаем' }).click();
  await expect(page.locator('.seat.is-me .seat-mood')).toHaveText('☕');
  await page.getByRole('button', { name: 'Убрать статус' }).click();
  await expect(page.getByLabel('Статус', { exact: true })).toHaveValue('');
  await expect(page.locator('.seat.is-me .seat-mood')).toHaveCount(0);
  await page.close();
});

test('кубик доступен при вводе, пропускает текущий ник и начинает заново при возврате к коту', async ({ browser }) => {
  const page = await enter(browser, 'Анна', null, { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).tap();
  const name = page.getByLabel('Ник', { exact: true });
  const dice = page.getByRole('button', { name: 'Случайный ник' });
  const glare = page.getByRole('radio', { name: avatars.glare.alt });
  await glare.tap();
  await dice.tap();
  await expect(name).toHaveValue('Кот Судья');
  await name.fill('Строгий взгляд');
  await dice.tap();
  await expect(name).not.toHaveValue('Строгий взгляд');
  await page.getByRole('radio', { name: avatars.ginger.alt }).tap();
  await glare.tap();
  await dice.tap();
  await expect(name).toHaveValue('Кот Судья');
  await page.close();
});

test('ники на диване видны целиком, герои не заслоняют друг друга', async ({ browser }) => {
  const page = await enter(browser, 'ТехноКнязь');
  const guests = [];
  for (const nick of ['Джонни Сильверхенд', 'Повелитель Праха', 'Старый Брон', 'Ви', 'Непобедимый ТехноКнязь!!'])
    guests.push(await enter(browser, nick, page.url()));
  await expect(page.locator('.couch-count')).toHaveText('На диване · 6');
  for (const [width, height] of [[1366, 768], [1100, 700], [1920, 1080], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await expect(async () => {
      const bad = await page.evaluate(() => {
        const box = (el) => el.getBoundingClientRect();
        const scene = box(document.querySelector('.couch-scene'));
        const names = [...document.querySelectorAll('.seat-name')].filter((el) => {
          const text = el.querySelector(':scope > span') ?? el;
          return text.scrollHeight > text.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1 || box(el).bottom > scene.bottom;
        });
        const bodies = [...document.querySelectorAll('.seat-body')].map(box);
        return [names.map((el) => el.textContent), bodies.filter((b, i) => i && b.left < bodies[i - 1].right).length];
      });
      expect(bad, `ширина ${width}`).toEqual([[], 0]);
    }).toPass({ timeout: 3000 });
  }
  await page.getByRole('button', { name: 'Все участники' }).last().click();
  await expect(page.locator('.people li')).toHaveCount(6);
  for (const g of [...guests, page]) await g.close();
});

test('прыжок между чатом и очередью: вкладка работает сразу, космос убирает за собой', async ({ browser }) => {
  const page = await enter(browser, 'Анна', null, { reducedMotion: 'no-preference' });
  await expect(page.locator('.room-arrival')).toHaveCount(0);
  const feed = page.locator('.feed');
  await page.getByRole('tab', { name: /Очередь/ }).click();
  await expect(feed).toHaveAttribute('data-warp', 'queue');
  // передумал на полпути — разворачиваемся
  await page.getByRole('tab', { name: 'Чат' }).click();
  await expect(feed).toHaveAttribute('data-warp', 'chat');
  // космос не гаснет в миг разворота
  const cover = await page.locator('.feed-warp').evaluate((cv) => cv.getContext('2d').getImageData(4, 4, 1, 1).data[3]);
  expect(cover).toBeGreaterThan(0);
  await page.getByLabel('Сообщение в чат').fill('привет');
  await expect(feed).not.toHaveAttribute('data-warp');
  const lit = await page.locator('.feed-warp').evaluate((cv) => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data.some(Boolean));
  expect(lit).toBe(false);
  await page.getByRole('tab', { name: /Очередь/ }).click();
  await expect(feed).not.toHaveAttribute('data-warp');
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
  await page.getByRole('tab', { name: 'Чат' }).click();
  await expect(feed).not.toHaveAttribute('data-warp');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('tab', { name: /Очередь/ }).click();
  await expect(page.locator('.q')).toBeVisible();
  await expect(feed).not.toHaveAttribute('data-warp');
  await page.close();
});

test('внешность из одной вкладки не откатывается из другой', async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    window.sockets = [];
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        window.sockets.push(this);
      }
    };
  });
  const one = await enter(context, 'Анна');
  const two = await context.newPage();
  await two.route('https://**', (route) => route.abort());
  await two.goto(one.url());
  await expect(two.locator('.couch')).toBeVisible();
  await one.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await one.getByRole('radio', { name: avatars.doublecat.alt }).check();
  await two.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await expect(two.getByRole('radio', { name: avatars.doublecat.alt })).toBeChecked();
  await two.getByRole('button', { name: '☕ за чаем' }).click();
  await expect(one.locator('.seat.is-me .seat-mood')).toHaveText('☕');
  await expect(one.getByRole('radio', { name: avatars.doublecat.alt })).toBeChecked();
  expect(await one.evaluate(() => localStorage.getItem('synckal:avatar'))).toBe('doublecat');
  // статус из второй вкладки виден в первой, не пропадает при обрыве связи и убирается откуда угодно
  const mood = one.getByLabel('Статус', { exact: true });
  await expect(mood).toHaveValue('☕ за чаем');
  await one.evaluate(() => window.sockets.at(-1).close());
  await expect(one.locator('.room-warn')).toBeVisible();
  await expect(one.locator('.room-warn')).toHaveCount(0);
  await expect(two.locator('.seat.is-me .seat-mood')).toHaveText('☕');
  await one.getByRole('button', { name: 'Убрать статус' }).click();
  await expect(two.getByLabel('Статус', { exact: true })).toHaveValue('');
  await expect(two.locator('.seat.is-me .seat-mood')).toHaveCount(0);
  await context.close();
});

test('старую картинку заменяет готовый аватар, выбор виден гостю', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  await page.evaluate(() => {
    const picture = 'px:' + 'f0a'.repeat(16) + ':' + 'A'.repeat(683) + '=';
    localStorage.setItem('synckal:avatar', picture);
    localStorage.setItem('synckal:picture', picture);
  });
  await page.reload();
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  const chosen = await page.evaluate(() => localStorage.getItem('synckal:avatar'));
  expect(Object.keys(avatars)).toContain(chosen);
  expect(await page.evaluate(() => localStorage.getItem('synckal:picture'))).toBeNull();
  await expect(page.locator('.sheet input[type=file]')).toHaveCount(0);
  const tiles = page.locator('.cast img');
  await expect(tiles).toHaveCount(Object.keys(avatars).length);
  expect(await tiles.evaluateAll((imgs) => new Set(imgs.map((img) => img.src)).size)).toBe(Object.keys(avatars).length);
  await page.evaluate(() => localStorage.setItem('synckal:avatar', 'scream'));
  await page.reload();
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await expect(page.getByLabel('Ник', { exact: true })).toHaveValue('Анна');
  await expect(page.locator('.cast input:checked')).toHaveCount(1);
  const guest = await enter(browser, 'Борис', page.url());
  await page.getByRole('radio', { name: avatars.voidcat.alt }).check();
  const src = await page.locator('.me-ava img').getAttribute('src');
  await expect(guest.getByRole('button', { name: 'Профиль: Анна' }).locator('.seat-body img').first()).toHaveAttribute('src', src);
  await page.close();
  await guest.close();
});

test('карточка участника: обращение в чате, модератор, выгнать вторым нажатием', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  const guest = await enter(browser, 'Ви', page.url());
  await page.getByRole('tab', { name: /Очередь/ }).click();
  await page.getByRole('button', { name: 'Профиль: Ви' }).click();
  await page.getByRole('button', { name: 'Сделать модератором' }).click();
  await expect(page.getByRole('dialog', { name: 'Профиль' }).locator('.role')).toHaveText('Модератор');
  await page.getByRole('button', { name: 'Обратиться в чате' }).click();
  const field = page.getByLabel('Сообщение в чат');
  await expect(field).toHaveValue('Ви, ');
  await expect(field).toBeFocused();
  await field.pressSequentially('привет');
  await field.press('Enter');
  await expect(guest.locator('.msg.is-ping')).toHaveText(/Ви, привет/);
  await page.waitForTimeout(550); // не чаще двух сообщений в секунду
  await field.fill('смотрим видео');
  await field.press('Enter');
  await expect(guest.locator('.msg-text').filter({ hasText: 'видео' })).toBeVisible();
  await expect(guest.locator('.msg.is-ping')).toHaveCount(1);
  // из чата тоже открывается профиль
  await guest.getByTitle('Открыть профиль').first().click();
  await expect(guest.getByRole('dialog', { name: 'Профиль' })).toContainText('Анна');

  await page.locator('.couch-count').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Ви/ }).click();
  await page.getByRole('button', { name: 'Назад' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Ви/ }).click();
  await page.getByRole('button', { name: 'Выгнать' }).click();
  await expect(guest.locator('.couch')).toBeVisible();
  await page.getByRole('button', { name: 'Точно выгнать?' }).click();
  await expect(guest.getByRole('heading', { name: 'Тебя выгнали из комнаты' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.couch-count')).toHaveText('На диване · 1');
  await page.close();
  await guest.close();
});

test('настройки: название комнаты у всех, личные — только у себя и после перезагрузки', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  await page.getByLabel('Настройки комнаты').click();
  const title = page.getByLabel('Название комнаты');
  await title.fill('Киновечер');
  await title.press('Enter');
  await page.getByLabel('Закрыть').click();
  await expect(page.locator('.couch h2')).toHaveText('Киновечер');

  const guest = await enter(browser, 'Борис', page.url());
  await expect(guest.locator('.couch h2')).toHaveText('Киновечер');
  await expect(guest.locator('.msg-sys.is-visit')).toHaveCount(2);
  await guest.getByRole('button', { name: 'Настройки' }).click();
  const sheet = guest.getByRole('dialog', { name: 'Настройки' });
  await expect(sheet.getByLabel('Название комнаты')).toHaveCount(0);
  await expect(sheet.getByText('Распустить комнату')).toHaveCount(0);
  await expect(sheet.getByText(/Подсветка|гирлянда/)).toHaveCount(0);
  await sheet.getByLabel('Крупный').check({ force: true });
  await sheet.getByText('Показывать, кто зашёл и вышел').click();
  await expect(guest.locator('.msg-sys.is-visit')).toHaveCount(0);
  await expect(page.locator('.msg-sys.is-visit')).toHaveCount(2);
  await guest.reload();
  await expect(guest.locator('.feed')).toHaveAttribute('data-text', 'l');
  await expect(guest.locator('.msg-sys.is-visit')).toHaveCount(0);
  await page.close();
  await guest.close();
});

test('первый вход: аватар без подписи, листание не меняет ник', async ({ browser }) => {
  const host = await enter(browser, 'Анна');
  const page = await enter(browser, null, host.url());
  const box = page.getByRole('dialog', { name: 'Кто садится на диван?' });
  const name = box.getByLabel('Ник', { exact: true });
  await expect(box.getByRole('radio')).toHaveCount(0);
  const who = box.getByRole('img');
  await expect(box.locator('.welcome-cast')).toHaveText('');
  const before = await who.getAttribute('aria-label');
  const cat = Object.values(avatars).find((a) => a.alt === before);
  await expect(name).not.toHaveValue('');
  await box.getByRole('button', { name: 'Случайный ник' }).click();
  await expect(name).toHaveValue(cat.names[0]);
  await box.getByRole('button', { name: 'Следующий герой' }).click();
  await expect(who).not.toHaveAttribute('aria-label', before);
  await expect(name).toHaveValue(cat.names[0]);
  await name.fill('Новенький');
  await box.getByRole('button', { name: 'Следующий герой' }).click();
  const chosen = await who.getAttribute('aria-label');
  await box.getByRole('button', { name: 'Войти' }).click();
  await expect(host.getByRole('button', { name: 'Профиль: Новенький' })).toBeVisible();
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await expect(page.getByRole('radio', { name: chosen })).toBeChecked();
  await host.close();
  await page.close();
});

test('на телефоне окна открываются на весь экран и ничего не вылезает за край', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true });
  let socket;
  await context.routeWebSocket('**/ws', (ws) => {
    ws.connectToServer();
    socket = ws;
  });
  const page = await enter(context, 'Анна');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 640 });
    await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
    const sheet = page.locator('.sheet');
    expect(await sheet.boundingBox()).toEqual({ x: 0, y: 0, width, height: 640 });
    expect(await page.locator('.sheet-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`me-${width}.png`) });
    await page.getByRole('radio', { name: avatars.voidcat.alt }).tap();
    await expect(sheet.locator('.cast')).toHaveText('Аватар');
    await expect(sheet.locator('.cast [title]')).toHaveCount(0);
    // Ошибка от сервера видна поверх модального окна.
    socket.send(JSON.stringify({ t: 'error', text: 'Нет прав' }));
    const toast = page.locator('.toast');
    await expect(toast).toHaveClass(/is-on/);
    expect(await toast.evaluate((el) => el.matches(':popover-open'))).toBe(true);
    await page.getByLabel('Закрыть').click();
    await expect(sheet).toHaveCount(0);
    await page.getByLabel('Настройки комнаты').click();
    expect(await page.locator('.sheet-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await context.close();
});
