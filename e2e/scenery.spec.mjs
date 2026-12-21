import { test, expect } from '@playwright/test';

const digest = (canvas) => canvas.evaluate(async (c) => {
  const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join();
});

test('кинотеатр внизу главной переключает фильм, без анимации стоит на месте и не расширяет страницу', async ({ page }) => {
  await page.goto('/');
  const screen = page.getByRole('button', { name: 'Переключить фильм на экране' });
  const canvas = page.locator('.divan canvas');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await screen.scrollIntoViewIfNeeded();
    // кнопка лежит ровно на экране: середины совпадают
    const [a, b] = [await screen.boundingBox(), await canvas.boundingBox()];
    expect(Math.abs(a.x + a.width / 2 - (b.x + b.width / 2))).toBeLessThan(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  // в тестах включён reducedMotion: кадр меняется только по нажатию
  const first = await digest(canvas);
  await page.waitForTimeout(400);
  expect(await digest(canvas)).toBe(first);
  await screen.click();
  await expect.poll(() => digest(canvas)).not.toBe(first);
  await screen.click();
  await screen.click();
  await expect.poll(() => digest(canvas)).toBe(first);
});

test('на несуществующей странице летит диван с котом', async ({ page }) => {
  await page.goto('/nope');
  await expect(page.getByRole('heading', { name: 'Такой страницы нет' })).toBeVisible();
  await expect.poll(() => page.locator('.lost-sofa').evaluate((c) => c.getContext('2d').getImageData(70, 60, 1, 1).data[3])).toBe(255);
  await page.getByText('На главную', { exact: true }).click();
  await expect(page.locator('.home')).toBeVisible();
});

test('при перестановке комнат карточка не появляется заново', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('https://**', (route) => route.abort());
  const room = (id) => ({ id, title: id, users: [{ name: 'Аня', color: '#b8a7f0', role: 'leader' }], videoId: null, video: '', author: '', playing: false, queue: 0 });
  let rooms = ['aaa', 'bbb', 'ccc'].map(room);
  await page.route('**/api/rooms', (route) => route.fulfill({ json: { rooms, online: 3, active: 3 } }));
  await page.goto('/');
  await page.locator('#rooms').scrollIntoViewIfNeeded();
  await expect(page.locator('.rc[data-in="done"]')).toHaveCount(3);
  rooms = [rooms[2], rooms[0], rooms[1]];
  await expect(page.locator('.rc').first()).toHaveAttribute('href', '/r/ccc', { timeout: 8000 });
  const replayed = await page.locator('.rc').evaluateAll((cards) => cards.flatMap((c) => c.getAnimations().map((a) => a.animationName)).filter(Boolean));
  expect(replayed).toEqual([]);
});
