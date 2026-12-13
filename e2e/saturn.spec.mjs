import { test, expect } from '@playwright/test';

test('Сатурн реагирует на перетаскивание, стрелки и смену ракурса', async ({ page }) => {
  await page.goto('/');
  const planet = page.getByRole('button', { name: 'Сменить ракурс Сатурна' });
  // В тестах включён reducedMotion, поэтому кадр меняется только по команде.
  expect(await planet.getAttribute('aria-pressed')).toBeNull();
  const image = () => planet.locator('canvas').evaluate((c) => {
    const ctx = c.getContext('2d');
    return Array.from(ctx.getImageData(c.width / 2, c.height / 2, 1, 80).data);
  });
  await expect.poll(async () => (await image()).some(Boolean)).toBe(true);
  const initial = await image();
  await planet.press('ArrowUp');
  await expect.poll(image).not.toEqual(initial);
  await planet.press('Home');
  await expect.poll(image).toEqual(initial);
  const { x, y, width, height } = await planet.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * .7, y + height * .28, { steps: 5 });
  await page.mouse.up();
  await expect.poll(image).not.toEqual(initial);
  await planet.press('Home');
  await expect.poll(image).toEqual(initial);
  const views = [initial];
  for (const key of ['Click', 'Enter', 'Space']) {
    if (key === 'Click') await planet.click();
    else await planet.press(key);
    await expect.poll(image).not.toEqual(views.at(-1));
    const next = await image();
    expect(views).not.toContainEqual(next);
    views.push(next);
  }
  await planet.click();
  await expect.poll(image).toEqual(initial);
});

test('после клика Сатурн продолжает вращаться', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const planet = page.getByRole('button', { name: 'Сменить ракурс Сатурна' });
  await planet.click();
  // Дожидаемся окончания перелёта камеры и проверяем движение облаков.
  await page.waitForTimeout(1800);
  const sample = () => planet.locator('canvas').evaluate(c =>
    Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 2, 140).data)
  );
  const first = await sample();
  await expect.poll(sample).not.toEqual(first);
});

test('внутри Сатурна кот смотрит ролик, экран приближается, Escape возвращает назад', async ({ page }) => {
  await page.goto('/');
  const planet = page.getByRole('button', { name: 'Сменить ракурс Сатурна' });
  const den = page.getByRole('dialog', { name: 'Внутри Сатурна' });
  const film = den.locator('video');
  await expect(page.locator('video')).toHaveCount(0);
  await planet.hover();
  await page.mouse.wheel(0, -120);
  await expect(den).toBeVisible();
  await expect(film).toBeVisible();
  await expect.poll(() => film.evaluate(v => v.muted && v.loop && v.currentTime > .15)).toBe(true);
  await den.getByRole('button', { name: 'Погладить кота' }).click();
  const width = (await film.boundingBox()).width;
  await den.getByRole('button', { name: 'Рассмотреть телевизор' }).click();
  await expect.poll(async () => (await film.boundingBox()).width).toBeGreaterThan(width * 2);
  await page.keyboard.press('Escape');
  await expect(den.getByRole('button', { name: 'Приблизить экран' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(den).toBeHidden();
  await expect(page.locator('video')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Внутрь Сатурна' }).click();
  await den.getByRole('button', { name: 'Приблизить экран' }).click();
  await expect(film).toBeInViewport({ ratio: .99 });
  await den.getByRole('button', { name: 'К Сатурну' }).click();
  await expect(den).toBeHidden();
  await expect(planet).toBeVisible();
});
