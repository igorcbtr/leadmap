import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const section = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('при первом открытии есть клиенты на всех этапах, дела на сегодня и подсказка', async ({ page, external }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  const intro = page.getByRole('complementary');
  await expect(intro).toContainText('все бизнесы, телефоны и клиенты выдуманы');

  await section(page, 'Клиенты');
  for (const stage of ['Новый', 'Связался', 'Ответил', 'Сделка', 'Отказ']) {
    await expect(column(page, stage).locator('button[data-client]')).toHaveCount(1);
  }
  await section(page, 'Сегодня');
  for (const name of ['Просроченные шаги', 'На сегодня', 'Пора уведомить о сборе данных']) {
    await expect(column(page, name).locator('button[data-client]')).not.toHaveCount(0);
  }

  await intro.getByRole('button', { name: 'Открыть пример клиента' }).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('textbox', { name: 'Текст', exact: true })).toHaveValue(/alex@example\.com/);
  await expect(panel.locator('iframe[title="Предпросмотр сайта"]')).toBeVisible();
  // Телефоны с кодом, которого не существует, почта только на example.com.
  const contacts = await panel.locator('.panel-contacts').innerText();
  expect(contacts).toContain('+373 00 000');
  for (const email of contacts.match(/[\w.-]+@[\w.-]+/g) ?? []) expect(email).toMatch(/@example\.com$/);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('подсказка закрывается, не возвращается и открывается меткой «Демо»', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('complementary').getByRole('button', { name: 'Понятно' }).click();
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('button[data-lead]').first()).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await page.getByRole('button', { name: 'Демо: все бизнесы выдуманы' }).click();
  await expect(page.getByRole('complementary')).toBeVisible();
});

test('«Сбросить демо» возвращает примеры после изменений', async ({ page }) => {
  await page.goto('/');
  await section(page, 'Клиенты');
  await column(page, 'Новый').getByRole('combobox').selectOption({ label: 'Отказ' });
  await expect(column(page, 'Отказ').locator('button[data-client]')).toHaveCount(2);
  await page.reload();
  await section(page, 'Клиенты');
  await expect(column(page, 'Отказ').locator('button[data-client]')).toHaveCount(2);

  const intro = page.getByRole('complementary');
  await intro.getByRole('button', { name: 'Сбросить демо' }).click();
  // Сброс перезагружает страницу: без ожидания нажатие ушло бы ещё на старую.
  await Promise.all([page.waitForEvent('load'), intro.getByRole('button', { name: 'Да, сбросить' }).click()]);
  // Подсказка появляется только после того, как новая страница ожила.
  await expect(intro).toBeVisible();
  await section(page, 'Клиенты');
  await expect(column(page, 'Новый').locator('button[data-client]')).toHaveCount(1);
  await expect(column(page, 'Отказ').locator('button[data-client]')).toHaveCount(1);
});

test('нетронутые примеры переходят на выбранный язык, изменённые остаются', async ({ page }) => {
  await page.goto('/');
  await section(page, 'Сегодня');
  await expect(page.getByText('Перезвонить после 15:00')).toBeVisible();
  await page.getByRole('button', { name: 'EN: Switch to English' }).click();
  await expect(page.getByText('Call back after 3 pm')).toBeVisible();

  await section(page, 'Clients');
  await column(page, 'New').getByRole('combobox').selectOption({ label: 'Declined' });
  await page.getByRole('button', { name: 'RU: Переключить на русский' }).click();
  await section(page, 'Сегодня');
  await expect(page.getByText('Call back after 3 pm')).toBeVisible();
});
