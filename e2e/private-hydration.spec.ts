import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Нажатие раньше, чем загрузился код страницы: браузер не должен отправить форму сам.
// Значения тестовые. База этого проекта своя: пароль задаётся только в последнем тесте.
const PASSWORD = 'e2e-test-password';
const SCRIPTS = '**/_next/static/**/*.js';

/** Все адреса, куда ходила страница, и тела отправленных форм. */
function watch(page: Page) {
  const urls: string[] = [];
  const posts: string[] = [];
  page.on('request', (r) => {
    urls.push(r.url());
    if (r.isNavigationRequest() && r.method() !== 'GET') posts.push(r.url());
  });
  return { urls, posts };
}

/** Держит скрипты, пока тест не отпустит. */
async function holdScripts(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(SCRIPTS, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

async function pressEverything(page: Page, label: string, button: string) {
  await page.getByLabel(label, { exact: true }).press('Enter');
  await page.getByRole('button', { name: button }).click({ force: true });
  // Отправка формы уводит со страницы не мгновенно: даём ей случиться, если она случится.
  await page.waitForTimeout(500);
}

async function typePasswords(page: Page) {
  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Пароль ещё раз').fill(PASSWORD);
}

test('пароль не попадает в адрес, пока скрипты не загрузились', async ({ page }) => {
  const seen = watch(page);
  const release = await holdScripts(page);
  await page.goto('/setup', { waitUntil: 'commit' });
  await typePasswords(page);
  const submit = page.getByRole('button', { name: 'Сохранить и войти' });
  await expect(submit).toBeDisabled();
  await pressEverything(page, 'Пароль ещё раз', 'Сохранить и войти');
  expect(page.url()).toMatch(/\/setup$/);
  expect(seen.urls.filter((u) => u.includes(PASSWORD) || u.includes('password='))).toEqual([]);
  expect(seen.posts).toEqual([]);

  release();
  await expect(submit).toBeEnabled();
  await expect(page.getByLabel('Пароль', { exact: true })).toHaveValue(PASSWORD);
});

test('скрипты не загрузились совсем', async ({ page }) => {
  const seen = watch(page);
  await page.route(SCRIPTS, (route) => route.abort());
  await page.goto('/setup');
  await typePasswords(page);
  await pressEverything(page, 'Пароль ещё раз', 'Сохранить и войти');
  expect(page.url()).toMatch(/\/setup$/);
  expect(seen.urls.filter((u) => u.includes('password='))).toEqual([]);
  expect(seen.posts).toEqual([]);
});

test.describe('без JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('форма не отправляется ни кнопкой, ни Enter', async ({ page }) => {
    const seen = watch(page);
    await page.goto('/setup');
    await typePasswords(page);
    await pressEverything(page, 'Пароль ещё раз', 'Сохранить и войти');
    expect(page.url()).toMatch(/\/setup$/);
    expect(seen.urls.filter((u) => u.includes('password='))).toEqual([]);
    expect(seen.posts).toEqual([]);
  });
});

test('вход: то же самое', async ({ page, request }) => {
  expect((await request.post('/api/auth/setup', { data: { password: PASSWORD } })).status()).toBe(200);
  const seen = watch(page);
  const release = await holdScripts(page);
  await page.goto('/login', { waitUntil: 'commit' });
  await page.getByLabel('Пароль').fill(PASSWORD);
  await pressEverything(page, 'Пароль', 'Войти');
  expect(page.url()).toMatch(/\/login$/);
  expect(seen.urls.filter((u) => u.includes('password='))).toEqual([]);

  release();
  const submit = page.getByRole('button', { name: 'Войти' });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole('button', { name: 'Выйти' })).toBeVisible();
});
