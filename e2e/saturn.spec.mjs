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
  const zoom = page.getByRole('button', { name: 'Внутрь Сатурна' });
  const initialPosition = await zoom.boundingBox();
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
  expect(await zoom.boundingBox()).toEqual(initialPosition);
  await planet.press('Home');
  await expect.poll(image).toEqual(initial);
  const views = [initial];
  for (const key of ['Click', 'Enter', 'Space']) {
    if (key === 'Click') await planet.click();
    else await planet.press(key);
    await expect.poll(image).not.toEqual(views.at(-1));
    expect(await zoom.boundingBox()).toEqual(initialPosition);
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

async function frame(page, skyOnly = false) {
  return page.locator('.pl-cv').evaluate(async (c, sky) => {
    const pixels = c.getContext('2d').getImageData(0, 0, c.width, sky ? c.height * .35 : c.height);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pixels.data)));
  }, skyOnly);
}

test('планетарий без видео, кот, программы, два уровня Escape и неподвижный кадр', async ({ page }) => {
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Внутри Сатурна' });
  const button = name => dialog.getByRole('button', { name });
  await page.getByRole('button', { name: 'Сменить ракурс Сатурна' }).hover();
  await page.mouse.wheel(0, -120);
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.locator('.pl-cv').evaluate(c => c.width)).toBeGreaterThan(300);
  await expect(dialog.locator('video')).toHaveCount(0);
  await page.mouse.move(0, 0);
  const initial = await frame(page);
  await page.waitForTimeout(250);
  expect(await frame(page)).toEqual(initial);
  await button('Погладить кота').click();
  expect(await frame(page)).not.toEqual(initial);
  await button('Программа: Небо Сатурна').click();
  await expect(button('Программа: Созвездия')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(button('Программа: Земля отсюда')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await button('Рассмотреть купол').click();
  await expect(button('К залу')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button('Приблизить небо')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('портретный планетарий помещается в экран и закрывается кнопкой', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button', { name: 'Внутрь Сатурна' }).click();
  const dialog = page.getByRole('dialog', { name: 'Внутри Сатурна' });
  const button = name => dialog.getByRole('button', { name });
  for (const name of ['К Сатурну','Приблизить небо','Программа: Небо Сатурна','Погладить кота']) {
    await expect(button(name)).toBeInViewport({ratio:.99});
  }
  await button('Приблизить небо').click();
  await expect(button('К залу')).toBeInViewport({ratio:.99});
  await button('К Сатурну').click();
  await expect(dialog).toBeHidden();
});

test('после начала сеанса небо сдвигается за секунду', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.locator('.saturn-zoom').click();
  await page.locator('.pl-cv').waitFor();
  await page.mouse.move(0,0);
  await page.waitForTimeout(5600);
  const first = await frame(page,true);
  await page.waitForTimeout(1000);
  expect(await frame(page,true)).not.toEqual(first);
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
  await expect(page.locator('.saturn-zoom')).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await checkSize();
  await planet.press('Home');
  await expect.poll(digest).toEqual(initial);
});

function seekFlight(portal, ms) {
  return portal.evaluate(async (c, time) => {
    for (const a of c.closest('dialog').getAnimations({ subtree: true })) {
      if (a.effect.getTiming().duration !== 1250) continue;
      a.pause();
      a.currentTime = time;
    }
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, ms);
}

test.describe('Пролёт на телефоне', () => {
  test.use({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, reducedMotion: 'no-preference' });

  test('плотность пикселей сохраняется, планета не двоится и знаки видны при приближении', async ({ page }) => {
    await page.goto('/');
    const source = page.locator('.saturn-planet canvas');
    const density = c => c.width / c.getBoundingClientRect().width;
    await expect.poll(() => source.evaluate(density)).toBeCloseTo(3, 2);
    await page.getByRole('button', { name: 'Внутрь Сатурна' }).click();
    const portal = page.locator('.saturn-approach');
    await seekFlight(portal, 65);
    await expect(source).toBeHidden();
    expect(await portal.evaluate(density)).toBeCloseTo(3, 2);
    await seekFlight(portal, 510);
    // Доля контрастных штрихов на освещённом участке выше колец.
    const contrast = await portal.evaluate(c => {
      const w = Math.floor(c.width / 4);
      const data = c.getContext('2d').getImageData(c.width * .18, c.height * .34, w, w).data;
      const step = 3 * devicePixelRatio;
      let edges = 0;
      for (let y = 0; y < w; y++) {
        for (let x = step; x < w; x++) {
          const i = 4 * (y * w + x);
          if (Math.abs(data[i] - data[i - 4 * step]) > 30) edges++;
        }
      }
      return edges / (w * w);
    });
    expect(contrast).toBeGreaterThan(.12);
    await page.keyboard.press('Escape');
    await expect(source).toBeVisible();
  });
});

test('живой пролёт можно развернуть по Escape и снова открыть двойным кликом', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const planet = page.getByRole('button', { name: 'Сменить ракурс Сатурна' });
  const dialog = page.getByRole('dialog', { name: 'Внутри Сатурна' });
  await planet.press('+');
  const portal = dialog.locator('.saturn-approach');
  await expect(portal).toBeVisible();
  const sample = async ms => {
    await seekFlight(portal, ms);
    return portal.evaluate(c => Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 2, 80).data));
  };
  const frame = await sample(250);
  expect(await sample(500)).not.toEqual(frame);
  await expect(portal).toHaveCSS('transform', 'none');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await planet.dblclick();
  await expect(dialog).toBeVisible();
  await page.getByRole('button', { name: 'К Сатурну' }).click();
  await expect(dialog).toBeHidden();
});

test('на обратном пути кот движется, а подложка планеты не закрывает комнату', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.locator('.saturn-zoom').click();
  const portal = page.locator('.saturn-approach');
  await expect(portal).toHaveCSS('opacity', '0');
  const cat = page.locator('.pl-cat');
  await cat.click();
  await page.keyboard.press('Escape');
  await seekFlight(portal, 720);
  const alpha = await portal.evaluate(c =>
    c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3]);
  expect(alpha).toBeLessThan(20);
  // Фиксируем камеру, но рисунок кота на холсте должен продолжать меняться.
  const catFrame = () => cat.evaluate(async button => {
    const c = button.parentElement.querySelector('canvas');
    const scale = c.width / c.clientWidth;
    const data = c.getContext('2d').getImageData(button.offsetLeft * scale, button.offsetTop * scale,
      button.offsetWidth * scale, button.offsetHeight * scale).data;
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
  });
  const first = await catFrame();
  await expect.poll(catFrame).not.toEqual(first);
});

test('кнопка «К Сатурну» не открывает главную на первом кадре отдаления', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.locator('.saturn-zoom').click();
  const dialog = page.locator('.saturn-world');
  await expect(dialog.locator('.saturn-interior')).toHaveCSS('opacity', '1');
  const back = dialog.getByRole('button', { name: 'К Сатурну' });
  await back.evaluate(button => {
    const sky = button.closest('dialog').querySelector('.saturn-sky');
    button.addEventListener('click', () => {
      window.skyFrames = [];
      const sample = () => {
        if (!sky.isConnected) return;
        window.skyFrames.push(Number(getComputedStyle(sky).opacity));
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }, { once: true });
  });
  await back.click();
  await expect(dialog).toBeHidden();
  const frames = await page.evaluate(() => window.skyFrames);
  expect(frames[0]).toBe(1);
  expect(frames).toEqual([...frames].sort((a, b) => b - a));
});
