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
  await expect(page.getByRole('button', { name: 'Внутрь Сатурна' })).toHaveCount(0);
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

test('после появления Сатурн рисуется в полном разрешении и продолжает вращаться после клика', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const planet = page.getByRole('button', { name: 'Сменить ракурс Сатурна' });
  await planet.click();
  // Дожидаемся окончания перелёта камеры и проверяем движение облаков.
  await page.waitForTimeout(1800);
  const canvas = planet.locator('canvas');
  expect(await canvas.evaluate(c => c.width === c.clientWidth && c.height === c.clientHeight)).toBe(true);
  const sample = () => canvas.evaluate(c =>
    Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 2, 140).data)
  );
  const first = await sample();
  await expect.poll(sample).not.toEqual(first);
});

test('Сатурн пересчитывает холст при смене ширины и сохраняет кадр после Home', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  const planet = page.getByRole('button', { name: 'Сменить ракурс Сатурна' });
  const canvas = planet.locator('canvas');
  const checkSize = async () => {
    await expect.poll(() => canvas.evaluate(c => {
      const { width, height } = c.getBoundingClientRect();
      const scale = Math.min(devicePixelRatio, 1600 / width);
      return c.width === Math.round(width * scale) && c.height === Math.round(height * scale);
    })).toBe(true);
  };
  const digest = () => canvas.evaluate(async c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
  });
  await checkSize();
  await expect.poll(() => canvas.evaluate(c => c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3])).toBe(255);
  const initial = await digest();
  await planet.press('ArrowRight');
  await expect.poll(digest).not.toEqual(initial);
  await page.setViewportSize({ width: 390, height: 844 });
  await checkSize();
  await planet.click();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await checkSize();
  await planet.press('Home');
  await expect.poll(digest).toEqual(initial);
});
