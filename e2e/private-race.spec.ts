import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { savedClient } from './private-data.ts';

// Ответы сервера приходят не в том порядке, в каком ушли запросы: экран не должен откатываться.

/** Ответ на первый подходящий запрос придерживается, пока тест его не отпустит. Сервер его уже выполнил. */
async function holdFirst(page: Page, url: string, method: string, change?: (body: Record<string, unknown>, n: number) => void) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let answered = () => {};
  const ready = new Promise<void>((resolve) => (answered = resolve));
  let count = 0;
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    const n = count++;
    const response = await route.fetch();
    const body = await response.json();
    change?.(body, n);
    if (n === 0) {
      answered();
      await held;
    }
    await route.fulfill({ response, json: body });
  });
  /** Отпускает ответ и ждёт, пока страница его разберёт. */
  const deliver = async () => {
    const got = page.waitForEvent('requestfinished', (r) => r.method() === method);
    release();
    await got;
    await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
  };
  return { ready, deliver };
}

async function openClient(page: Page) {
  const { place, id } = await savedClient(page.request);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Разделы' }).getByRole('button', { name: 'Клиенты' }).click();
  await page.getByRole('button', { name: place.name }).click();
  return { place, id, panel: page.getByRole('dialog') };
}

test('поздний ответ на правку не убирает только что созданный черновик', async ({ page }) => {
  const { panel } = await openClient(page);
  await panel.getByRole('button', { name: 'Сделать по шаблону' }).click();
  await panel.getByRole('textbox', { name: 'Текст', exact: true }).fill('Мой текст');
  const patch = await holdFirst(page, '**/api/clients/*', 'PATCH');
  await panel.getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
  const headline = panel.getByLabel('Заголовок', { exact: true });
  await expect(headline).toBeVisible();
  await patch.ready;
  await patch.deliver();
  await expect(headline).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Текст', exact: true })).toHaveValue('Мой текст');
});

test('поздний ответ прежних настроек не возвращает их на экран', async ({ page }) => {
  await savedClient(page.request);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Разделы' }).getByRole('button', { name: 'Клиенты' }).click();
  await page.getByText('Мои контакты и настройки').click();
  const name = page.getByLabel('Ваше имя или название');
  const save = page.getByRole('button', { name: 'Сохранить настройки' });
  const put = await holdFirst(page, '**/api/settings', 'PUT');
  await name.fill('Первое');
  await save.click();
  await put.ready;
  await name.fill('Второе');
  const second = page.waitForResponse('**/api/settings');
  await save.click();
  await second;
  await put.deliver();
  await expect(name).toHaveValue('Второе');
});

test('поздний ответ не уменьшает показанный расход на Gemini', async ({ page }) => {
  const { panel } = await openClient(page);
  const spent = (value: number) => (body: Record<string, unknown>) => Object.assign(body.ai as object, { spentUsd: value });
  const text = await holdFirst(page, '**/api/texts', 'POST', spent(0.1));
  await holdFirst(page, '**/api/draft', 'POST', spent(0.2)).then((draft) => void draft.ready.then(draft.deliver));
  await panel.getByRole('button', { name: 'Сделать по шаблону' }).click();
  await text.ready;
  await panel.getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
  await expect(panel.getByLabel('Заголовок', { exact: true })).toBeVisible();
  await text.deliver();
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByText('Мои контакты и настройки').click();
  await expect(page.getByText('0.2000')).toBeVisible();
});

/** Поиск целиком поддельный: бизнес взят из сохранённого клиента, сервер поиска не участвует. */
async function fakeSearch(page: Page) {
  const { id } = await savedClient(page.request);
  const { clients } = await (await page.request.get('/api/clients')).json();
  const lead = clients.find((c: { id: string }) => c.id === id).lead;
  const area = { id: 'relation/1', name: 'Тестовый район', kind: 'suburb', bbox: [27.9, 45.9, 28.2, 46.2], geometry: null };
  const snapshot = {
    id: 'job', phase: 'osm', area, startedAt: new Date().toISOString(), elapsedMs: 1, version: 1, total: 1, leads: [lead],
    release: null, fetchedAt: null, fromCache: false, osm: { state: 'pending' }, error: null,
  };
  await page.route('**/api/geocode', (route) => route.fulfill({ json: { areas: [area] } }));
  await page.route('**/api/search', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/mark', (route) => {
    const { mark } = route.request().postDataJSON() as { mark: string | null };
    return route.fulfill({ json: { lead: { ...lead, status: mark === 'no_site' ? 'no_site_confirmed' : lead.status, mark } } });
  });
  return { lead, snapshot };
}

test('ответ опроса, ушедший до отметки, её не отменяет', async ({ page }) => {
  const { lead, snapshot } = await fakeSearch(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let asked = () => {};
  const polled = new Promise<void>((resolve) => (asked = resolve));
  await page.route('**/api/search/job*', async (route) => {
    asked();
    await held;
    await route.fulfill({ json: { ...snapshot, phase: 'done', version: 2 } });
  });
  await page.goto('/');
  await page.getByRole('search').getByRole('textbox').fill('тест');
  await page.getByRole('button', { name: 'Найти' }).click();
  await page.getByRole('button', { name: new RegExp(lead.name) }).click();
  await polled;
  await page.getByRole('button', { name: 'Сайта нет', exact: true }).click();
  const marked = page.getByRole('button', { name: 'Снять отметку' });
  await expect(marked).toBeVisible();
  const got = page.waitForEvent('requestfinished', (r) => r.url().includes('/api/search/job'));
  release();
  await got;
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
  await expect(marked).toBeVisible();
});
