import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { savedClient } from './private-data.ts';

// Этап 2 на настоящем сервере.
test('правки переживают перезагрузку, поля черновика ждут ответа, «Вернуть прежний»', async ({ page }) => {
  const { place } = await savedClient(page.request);
  const open = async () => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Разделы' }).getByRole('button', { name: 'Клиенты' }).click();
    await page.getByRole('button', { name: place.name }).click();
  };
  const panel = page.getByRole('dialog');
  const headline = panel.getByLabel('Заголовок', { exact: true });
  const body = panel.getByRole('textbox', { name: 'Текст', exact: true });
  await open();
  await panel.getByRole('button', { name: 'Сделать по шаблону' }).click();
  await body.fill('Мой текст');
  await panel.getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
  await headline.fill('Мой заголовок');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  await open();
  await expect(body).toHaveValue('Мой текст');
  await expect(headline).toHaveValue('Мой заголовок');
  // Ответ сервера задерживается, пока тест не отпустит его.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/draft', async (route) => {
    await held;
    await route.continue();
  });
  await panel.getByRole('button', { name: 'Сделать заново по шаблону' }).click();
  await expect(headline).toBeDisabled();
  await expect(panel.getByRole('radio', { name: 'Крупный' })).toBeDisabled();
  release();
  await expect(headline).toBeEnabled();
  await expect(headline).toHaveValue(place.name);
  await panel.getByRole('button', { name: 'Вернуть прежний черновик' }).click();
  await expect(headline).toHaveValue('Мой заголовок');
  await open();
  await expect(headline).toHaveValue('Мой заголовок');
});

test('клиенты, тексты, черновик, «не связываться» и удаление через сервер', async ({ page, external }) => {
  const api = page.request;
  const { place, id } = await savedClient(api);
  const list = await (await api.get('/api/clients')).json();
  expect(list.ai).toMatchObject({ available: false });
  expect((await api.post('/api/draft', { data: { clientId: id, lang: 'ru', ai: false }, headers: { origin: 'http://evil.example' } })).status()).toBe(403);

  await page.goto('/');
  await page.getByRole('navigation', { name: 'Разделы' }).getByRole('button', { name: 'Клиенты' }).click();
  await page.getByRole('combobox', { name: `Этап: ${place.name}` }).selectOption({ label: 'Ответил' });
  await expect(page.getByRole('region', { name: 'Ответил', exact: true })).toContainText(place.name);
  await page.getByRole('button', { name: place.name }).click();
  const panel = page.getByRole('dialog');
  await panel.getByLabel('Заметки').fill('секретная заметка');
  await panel.getByRole('button', { name: /^Почта:/ }).click();
  await panel.getByLabel('Как получено').fill('попросил сам');
  await panel.getByRole('button', { name: 'Записать согласие' }).click();
  await expect(panel.locator(`a[href="mailto:${place.emails[0].value}"]`)).toBeVisible();
  await panel.getByRole('button', { name: 'Сделать по шаблону' }).click();
  await expect(panel.getByRole('textbox', { name: 'Текст', exact: true })).not.toHaveValue('');
  await panel.getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
  await expect(panel.frameLocator('iframe[title="Предпросмотр сайта"]').locator('h1')).toHaveText(place.name);
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await expect(panel).toHaveCount(0);

  await page.reload();
  await page.getByRole('navigation', { name: 'Разделы' }).getByRole('button', { name: 'Клиенты' }).click();
  await expect(page.getByRole('region', { name: 'Ответил', exact: true })).toContainText(place.name);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Скачать CSV' }).click()]);
  const csv = readFileSync(await download.path(), 'utf8');
  expect(csv).toContain('секретная заметка');
  expect(csv).toContain('попросил сам');

  expect((await api.patch(`/api/clients/${id}`, { data: { doNotContact: true } })).status()).toBe(200);
  for (const [url, data] of [
    ['/api/texts', { clientId: id, kind: 'message', lang: 'ru', ai: false }],
    ['/api/draft', { clientId: id, lang: 'ru', ai: false }],
  ] as const) {
    expect((await api.post(url, { data })).status(), url).toBe(403);
  }

  expect((await api.delete(`/api/clients/${id}`)).status()).toBe(200);
  expect((await api.post('/api/clients', { data: { placeId: place.id } })).ok()).toBe(false);
  const after = await (await api.get('/api/clients')).json();
  expect(after.clients.map((c: { id: string }) => c.id)).not.toContain(id);
  expect(external).toEqual([]);
});
