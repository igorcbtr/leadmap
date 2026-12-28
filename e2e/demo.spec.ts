import { existsSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { distanceMeters } from '../src/lib/geo.ts';
import { DEMO_PLACES } from '../src/lib/sources/demo.ts';
import { expect, test } from './fixtures.ts';

const rows = (page: Page) => page.locator('button[data-lead]');
const card = (page: Page) => page.locator('article.card');
const map = (page: Page) => page.getByRole('region', { name: 'Карта бизнесов' });
/** Карта закончила движение: щелчок по масштабу во время анимации обрывает её. */
const settled = (page: Page) => expect(map(page)).toHaveAttribute('data-moving', 'false');

async function open(page: Page) {
  await page.goto('/');
  await expect(rows(page).first()).toBeVisible();
  await expect(map(page).locator('canvas')).toBeVisible();
  await settled(page);
}

async function search(page: Page, query: string) {
  await page.getByRole('textbox', { name: 'Город, район или адрес' }).fill(query);
  await page.getByRole('button', { name: 'Найти' }).click();
}

test('поиск района и пустой ответ', async ({ page, external }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await expect(page.getByText('Демо: все бизнесы выдуманы')).toBeVisible();
  await search(page, 'Ботаника, Кишинёв');
  await expect(page.locator('.count strong')).toHaveText('Ботаника');
  await search(page, 'Лондон');
  await expect(page.getByText('Такое место не найдено')).toBeVisible();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('фильтры', async ({ page }) => {
  await open(page);
  const shown = () => page.locator('.count span');
  const before = await shown().textContent();
  await page.getByText('Фильтры', { exact: true }).click();
  await page.getByRole('checkbox', { name: /Только соцсети/ }).uncheck();
  await expect(shown()).not.toHaveText(before!);
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(shown()).toHaveText(before!);
  await page.getByRole('searchbox').fill('белый кит');
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('searchbox').fill('нет такого');
  await expect(page.getByText('Под фильтры ничего не подходит.')).toBeVisible();
});

test('клик в списке ведёт к точке и открывает карточку, клик по точке подсвечивает строку', async ({ page }) => {
  await open(page);
  const row = rows(page).filter({ hasText: 'Барбершоп «Три расчёски»' });
  await page.getByRole('searchbox').fill('Барбершоп');
  await row.click();
  const target = DEMO_PLACES.find((p) => p.name === 'Барбершоп «Три расчёски»')!;
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(target.name);
  await expect(card(page).getByRole('link', { name: /\+373 00/ })).toHaveAttribute('href', /^tel:\+37300/);
  await expect(card(page).getByText('В OpenStreetMap у этого бизнеса сайт тоже не указан.')).toBeVisible();
  await expect
    .poll(async () => {
      const [lat, lon] = ((await map(page).getAttribute('data-center')) ?? '0,0').split(',').map(Number);
      return distanceMeters(lat, lon, target.lat, target.lon);
    })
    .toBeLessThan(600);
  expect(Number(await map(page).getAttribute('data-zoom'))).toBeGreaterThanOrEqual(16);

  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(row).toBeFocused();
  // Точка стоит левее центра на половину ширины карточки.
  const box = (await map(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2 - 190, box.y + box.height / 2);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(target.name);
  await expect(row).toHaveAttribute('aria-current', 'true');
});

test('«Искать в этой области» берёт то, что на экране', async ({ page }) => {
  await open(page);
  const count = page.locator('.count span');
  const whole = await count.textContent();
  const zoomIn = page.getByRole('button', { name: 'Приблизить' });
  const zoom = async () => Number(await map(page).getAttribute('data-zoom'));
  for (let i = 0; i < 2; i++) {
    const before = await zoom();
    await zoomIn.click();
    await settled(page);
    expect(await zoom()).toBeCloseTo(before + 1, 0);
  }
  await page.getByRole('button', { name: 'Искать в этой области' }).click();
  await expect(count).not.toHaveText(whole!);
});

test('отметка сохраняется в браузере', async ({ page }) => {
  await open(page);
  await page.getByRole('searchbox').fill('Барбершоп');
  await rows(page).first().click();
  await card(page).getByRole('button', { name: 'Сайта нет' }).click();
  await expect(card(page).getByText('Сайта нет (проверено вами)')).toBeVisible();
  await page.reload();
  await page.getByRole('searchbox').fill('Барбершоп');
  await expect(rows(page).first()).toContainText('Сайта нет (проверено вами)');
});

test('клавиатура: стрелки по списку', async ({ page }) => {
  await open(page);
  await rows(page).first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeVisible();
});

test('изменения и чужие сервисы в демо закрыты', async ({ request }) => {
  for (const [url, data] of [
    ['/api/check', { ids: ['demo-01'] }],
    ['/api/mark', { id: 'demo-01', mark: 'no_site' }],
    ['/api/auth/setup', { password: 'x'.repeat(10) }],
    ['/api/clients', { placeId: 'demo-01' }],
    ['/api/texts', { clientId: 'x', kind: 'message', lang: 'ru', ai: true }],
    ['/api/draft', { clientId: 'x', lang: 'ru', ai: true }],
  ] as const) {
    expect((await request.post(url, { data })).status(), url).toBe(403);
  }
  expect((await request.patch('/api/clients/x', { data: { notes: 'a' } })).status()).toBe(403);
  expect((await request.delete('/api/clients/x')).status()).toBe(403);
  expect((await request.put('/api/settings', { data: {} })).status()).toBe(403);
  expect((await request.post('/api/backup', { data: {} })).status()).toBe(403);
  for (const url of ['/api/clients', '/api/clients/export', '/api/backup']) expect((await request.get(url)).status(), url).toBe(403);
  // Экранов пароля в демо нет совсем.
  for (const url of ['/login', '/setup']) expect((await request.get(url)).status(), url).toBe(404);
  expect(existsSync(process.env.LEADMAP_E2E_DEMO_DIR!), 'демо не пишет на диск').toBe(false);
});

test('заголовки защиты не мешают карте и предпросмотру сайта', async ({ page }) => {
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { reportViolation: (s: string) => void }).reportViolation(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  const response = await page.goto('/');
  const headers = response!.headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy']).not.toContain('unsafe-eval');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

  await expect(page.locator('[data-moving="false"]')).toBeVisible();
  await rows(page).first().click();
  await card(page).getByRole('button', { name: 'Сохранить в клиенты' }).click();
  await card(page).getByRole('button', { name: 'Открыть клиента' }).click();
  const client = page.getByRole('dialog');
  await client.getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
  await expect(client.frameLocator('iframe[title="Предпросмотр сайта"]').locator('h1')).toBeVisible();
  await client.getByLabel('Что написать').selectOption('flyer');
  await client.getByRole('button', { name: 'Сделать по шаблону' }).click();
  await expect(client.frameLocator('iframe[title="Как будет выглядеть листовка"]').getByRole('img', { name: 'QR' })).toBeVisible();
  expect(violations).toEqual([]);
});

test.describe('телефон 375 px', () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });
  test('список, карта и карточка помещаются на экране', async ({ page }) => {
    await page.goto('/');
    await expect(rows(page).first()).toBeVisible();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await rows(page).first().tap();
    await expect(card(page)).toBeVisible();
    await expect(map(page)).toBeVisible();
    const box = (await card(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await card(page).getByRole('button', { name: 'Закрыть карточку' }).tap();
    // Поиск по области с вкладки карты возвращает к списку, где видны ход и результат.
    await page.getByRole('button', { name: 'Искать в этой области' }).tap();
    await expect(page.getByRole('button', { name: 'Список' })).toHaveAttribute('aria-pressed', 'true');
  });
});
