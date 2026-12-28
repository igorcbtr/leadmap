import { expect, test } from './fixtures.ts';

const CYRILLIC = /\p{Script=Cyrillic}/u;

test.describe('браузер на английском', () => {
  test.use({ locale: 'en-US' });

  test('демо открывается по-английски, выбор языка запоминается', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle('LeadMap — Businesses with no website found');
    await expect(page.getByRole('heading', { name: 'Clients' })).toBeHidden();
    await expect(page.locator('.count')).toContainText('Chisinau');
    await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();

    await page.getByRole('button', { name: 'RU: Переключить на русский' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page).toHaveTitle('LeadMap — Бизнесы, у которых не найден сайт');
    await expect(page.locator('.count')).toContainText('Кишинёв');
    await expect(page.getByRole('button', { name: 'Приблизить' })).toBeVisible();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.getByRole('button', { name: 'Клиенты', exact: true })).toBeVisible();
  });

  test('в английском интерфейсе нет русских подписей, кроме названий из данных', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-lead]').first().click();
    const card = page.locator('.card');
    await expect(card.getByRole('heading', { name: 'Why this status' })).toBeVisible();
    for (const part of ['.topbar', '.filters', '.card ul', '.card fieldset', '.card .crm-box']) {
      for (const text of await page.locator(part).allInnerTexts()) {
        expect(text.replace('RU', ''), part).not.toMatch(CYRILLIC);
      }
    }
    await card.getByRole('button', { name: 'Save to clients' }).click();
    await card.getByRole('button', { name: 'Open the client' }).click();
    const panel = page.getByRole('dialog');
    await panel.getByRole('button', { name: 'Make from template' }).click();
    await expect(panel.getByText('This is a template.')).toBeVisible();
    for (const label of await panel.locator('h3, legend, summary, button').allInnerTexts()) {
      expect(label).not.toMatch(CYRILLIC);
    }
  });

  test('сервер отвечает на языке запроса', async ({ request }) => {
    const english = await request.post('/api/mark', { data: {} });
    expect(await english.json()).toEqual({ error: 'Not available in the demo.' });
    const russian = await request.post('/api/mark', { data: {}, headers: { cookie: 'leadmap_lang=ru' } });
    expect(await russian.json()).toEqual({ error: 'В демо это недоступно.' });
  });
});
