import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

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
const myColor = (page) => page.locator('.seat.is-me').evaluate((el) => el.style.getPropertyValue('--ava'));

test('профиль: персонаж, цвет, ник и статус сразу видны гостю и сохраняются после перезагрузки', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  const guest = await enter(browser, 'Борис', page.url());
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Мой профиль' });
  await sheet.getByRole('radio', { name: /Призрак$/ }).check({ force: true });
  await sheet.getByLabel('Цвет 3', { exact: true }).check({ force: true });
  const seat = guest.getByRole('button', { name: 'Профиль: Анна' });
  await expect(seat).toHaveCSS('--ava', '#6fd8f2');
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
  expect(await myColor(page)).toBe('#6fd8f2');
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await expect(sheet.getByRole('radio', { name: /Призрак$/ })).toBeChecked();
  await page.close();
  await guest.close();
});

test('кубик: сначала ники героя, потом случайные; крестик убирает статус', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  const { names } = JSON.parse(readFileSync('server/profile.json', 'utf8')).avatars.robot;
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await page.getByRole('radio', { name: /Робот$/ }).check({ force: true });
  const name = page.getByLabel('Ник', { exact: true });
  const dice = page.getByRole('button', { name: 'Случайный ник' });
  for (const nick of names) {
    await dice.click();
    await expect(name).toHaveValue(nick);
  }
  await dice.click();
  await expect(name).not.toHaveValue(new RegExp(`^(${names.join('|')}|Анна)$`));
  const last = await name.inputValue();
  await expect(page.locator('.seat.is-me .seat-name')).toHaveText(last);
  await page.getByRole('button', { name: '☕ за чаем' }).click();
  await expect(page.locator('.seat.is-me .seat-mood')).toHaveText('☕');
  await page.getByRole('button', { name: 'Убрать статус' }).click();
  await expect(page.getByLabel('Статус', { exact: true })).toHaveValue('');
  await expect(page.locator('.seat.is-me .seat-mood')).toHaveCount(0);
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
  await one.getByRole('radio', { name: /Робот$/ }).check({ force: true });
  await two.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await expect(two.getByRole('radio', { name: /Робот$/ })).toBeChecked();
  await two.getByRole('button', { name: '☕ за чаем' }).click();
  await expect(one.locator('.seat.is-me .seat-mood')).toHaveText('☕');
  await expect(one.getByRole('radio', { name: /Робот$/ })).toBeChecked();
  expect(await one.evaluate(() => localStorage.getItem('synckal:avatar'))).toBe('robot');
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

test('своя картинка превращается в пиксельную и доходит до гостя', async ({ browser }) => {
  const page = await enter(browser, 'Анна');
  const guest = await enter(browser, 'Борис', page.url());
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  const file = page.locator('.cast-own input');
  await file.setInputFiles({ name: 'битая.png', mimeType: 'image/png', buffer: Buffer.from('не картинка') });
  await expect(page.locator('.toast')).toContainText('Не получилось открыть картинку');
  await file.setInputFiles('public/og.png');
  await expect(page.getByRole('radio', { name: 'Своя картинка' })).toBeChecked();
  const face = guest.getByRole('button', { name: 'Профиль: Анна' }).locator('.seat-body.is-pic img');
  await expect(face).toHaveAttribute('src', /^data:image\/png/);
  expect(await face.evaluate((el) => el.naturalWidth)).toBe(128); // 32 точки, каждая вчетверо крупнее
  // выбрали персонажа — картинка остаётся в наборе
  await page.getByRole('radio', { name: /Киберкот$/ }).check({ force: true });
  await expect(face).toHaveCount(0);
  await page.getByRole('radio', { name: 'Своя картинка' }).check({ force: true });
  await expect(face).toHaveCount(1);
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

test('первый вход: герой и его ник уже подобраны, свой ник при листании не теряется', async ({ browser }) => {
  const host = await enter(browser, 'Анна');
  const page = await enter(browser, null, host.url());
  const box = page.getByRole('dialog', { name: 'Кто садится на диван?' });
  await expect(box.getByLabel('Ник', { exact: true })).not.toHaveValue('');
  const who = box.locator('figcaption');
  const before = await who.textContent();
  await box.getByRole('button', { name: 'Следующий герой' }).click();
  await expect(who).not.toHaveText(before);
  await box.getByLabel('Ник', { exact: true }).fill('Новенький');
  await box.getByRole('button', { name: 'Следующий герой' }).click();
  const chosen = await who.textContent();
  await box.getByRole('button', { name: 'Войти' }).click();
  await expect(host.getByRole('button', { name: 'Профиль: Новенький' })).toBeVisible();
  await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
  await expect(page.getByRole('radio', { name: new RegExp(', ' + chosen + '$') })).toBeChecked();
  await host.close();
  await page.close();
});

test('на телефоне окна открываются на весь экран и ничего не вылезает за край', async ({ browser }, testInfo) => {
  for (const width of [320, 390]) {
    const page = await enter(browser, 'Анна', null, { viewport: { width, height: 640 }, hasTouch: true, isMobile: true });
    await page.getByRole('button', { name: 'Мой профиль', exact: true }).click();
    const sheet = page.locator('.sheet');
    expect(await sheet.boundingBox()).toEqual({ x: 0, y: 0, width, height: 640 });
    expect(await page.locator('.sheet-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`me-${width}.png`) });
    // уведомление видно поверх окна, а не под ним
    await page.locator('.cast-own input').setInputFiles({ name: 'битая.png', mimeType: 'image/png', buffer: Buffer.from('нет') });
    const toast = page.locator('.toast');
    await expect(toast).toHaveClass(/is-on/);
    expect(await toast.evaluate((el) => el.matches(':popover-open'))).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`toast-${width}.png`) });
    await page.getByLabel('Закрыть').click();
    await expect(sheet).toHaveCount(0);
    await page.getByLabel('Настройки комнаты').click();
    expect(await page.locator('.sheet-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.close();
  }
});
