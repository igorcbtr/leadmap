import { expect, test } from './fixtures.ts';

// Один сценарий по порядку: пароль задаётся на пустой базе ровно один раз. Значения тестовые.
const PASSWORD = 'e2e-test-password';

test('первый пароль, вход, выход и ограничение попыток', async ({ page, request }) => {
  expect((await request.post('/api/search', { data: { bbox: [28.8, 47, 28.9, 47.1] } })).status()).toBe(401);
  expect((await request.post('/api/auth/setup', { data: { password: PASSWORD }, headers: { host: 'evil.example' } })).status()).toBe(403);
  expect((await request.post('/api/auth/setup', { data: { password: PASSWORD }, headers: { origin: 'http://evil.example' } })).status()).toBe(403);

  await page.goto('/');
  await expect(page).toHaveURL(/\/setup$/);
  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Пароль ещё раз').fill('different-one');
  // Кнопка включается, когда страница готова принимать нажатия.
  await expect(page.getByRole('button', { name: 'Сохранить и войти' })).toBeEnabled();
  await page.getByRole('button', { name: 'Сохранить и войти' }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText('Пароли не совпадают.');
  await page.getByLabel('Пароль ещё раз').fill(PASSWORD);
  await page.getByRole('button', { name: 'Сохранить и войти' }).click();
  await expect(page.getByText('Введите город, район или адрес')).toBeVisible();

  const cookie = (await page.context().cookies()).find((c) => c.name === 'leadmap_session')!;
  expect([cookie.httpOnly, cookie.sameSite]).toEqual([true, 'Strict']);
  expect((await request.post('/api/auth/setup', { data: { password: 'another-password' } })).status()).toBe(409);

  // Ошибки источников доходят до пользователя понятными словами.
  await page.getByRole('textbox', { name: 'Город, район или адрес' }).fill('Кишинёв');
  await page.getByRole('button', { name: 'Найти' }).click();
  await expect(page.getByText('Сервис поиска мест занят или недоступен.')).toBeVisible();
  const tooLarge = await page.evaluate(async () => {
    const response = await fetch('/api/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"bbox":[20,40,30,50]}' });
    return { status: response.status, body: await response.text() };
  });
  expect(tooLarge.status).toBe(422);
  expect(tooLarge.body).toMatch(/км/);

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Пароль').fill(PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('button', { name: 'Выйти' })).toBeVisible();

  const attempt = (password: string) => request.post('/api/auth/login', { data: { password } }).then((r) => r.status());
  for (let i = 0; i < 4; i++) expect(await attempt('wrong-password')).toBe(401);
  expect(await attempt('wrong-password')).toBe(429);
  expect(await attempt(PASSWORD)).toBe(429);
});
