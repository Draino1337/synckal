import { test, expect } from '@playwright/test';

test('шапка выводит сводку, сохраняет высоту и отключает движение по системной настройке', async ({ page }) => {
  await page.goto('/');
  const sky = page.getByRole('button', { name: 'Запустить комету для кота' });
  await expect(sky).toBeDisabled();
  await expect(page.locator('.hdr-count')).toHaveAttribute('title', /[1-9]\d* онлайн · \d+ комнат/);
  await expect(page.locator('.hdr-moon')).toHaveAttribute('aria-label', /.+/);
  for (const width of [320, 390, 660, 720, 1024, 2048]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator('.hdr')).toHaveCSS('height', '48px');
    const logo = await page.locator('.logo-word').boundingBox();
    const area = await sky.boundingBox();
    const count = await page.locator('.hdr-count').boundingBox();
    expect(area.x).toBeGreaterThanOrEqual(logo.x + logo.width);
    expect(area.width).toBeGreaterThanOrEqual(42);
    expect(count.x + count.width).toBeLessThanOrEqual(width);
  }
});

test('кот ловит комету, возвращается к логотипу, а НЛО можно поймать', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const sky = page.getByRole('button', { name: 'Запустить комету для кота' });
  const cat = page.locator('.logo-cat pre');
  await sky.click();
  await expect(cat).toContainText('─', { timeout: 6500 });
  expect((await cat.boundingBox()).x).toBeGreaterThan((await sky.boundingBox()).x);
  await expect(cat).toHaveCSS('transform', 'none');
  const ufo = page.getByRole('button', { name: 'Поймать НЛО' });
  await expect(ufo).toBeVisible({ timeout: 8000 });
  await ufo.focus();
  await ufo.press('Enter');
  await expect(page.locator('.hdr-in [role=status]')).toHaveText('НЛО поймано!');
  await expect(ufo).toBeHidden();
  await sky.click();
  await expect(page.locator('.logo-cat')).toHaveClass(/is-hunting/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(cat).toHaveCSS('transform', 'none');
});
