import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Этап 2 в демо: всё происходит в браузере, на сервер ничего не пишется.
const SALON = 'Салон «Лунная прядь»';

// Эти сценарии начинаются с пустого списка клиентов. Примеры первого открытия проверяет demo-seed.spec.ts.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    if (localStorage.getItem('leadmap.demo.crm')) return;
    const sender = { name: '', phone: '', email: '', link: '' };
    localStorage.setItem('leadmap.demo.crm', JSON.stringify({ clients: [], settings: { sender, aiLimitUsd: 1 }, removed: [] }));
    localStorage.setItem('leadmap.demo.intro', 'closed');
  }),
);

const rows = (page: Page) => page.locator('button[data-lead]');
const card = (page: Page) => page.locator('article.card');
const panel = (page: Page) => page.getByRole('dialog');
const section = (page: Page, name: 'Поиск' | 'Клиенты' | 'Сегодня') =>
  page.getByRole('navigation', { name: 'Разделы' }).getByRole('button', { name }).click();

async function openCard(page: Page, name = SALON) {
  await page.goto('/');
  await page.getByRole('searchbox').fill(name);
  await rows(page).first().click();
  await expect(card(page)).toBeVisible();
}

async function saveAndOpen(page: Page, name = SALON) {
  await openCard(page, name);
  await card(page).getByRole('button', { name: 'Сохранить в клиенты' }).click();
  await card(page).getByRole('button', { name: 'Открыть клиента' }).click();
  await expect(panel(page)).toBeVisible();
}

const day = (shift: number) => {
  const d = new Date(Date.now() + shift * 86_400_000);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

test('сохранить, перевести по колонкам, «Сегодня», CSV', async ({ page, external }) => {
  const writes: string[] = [];
  // Поиск в демо тоже POST, он ничего не записывает.
  page.on('request', (r) => r.method() !== 'GET' && !r.url().endsWith('/api/search') && writes.push(r.url()));
  await openCard(page);
  await card(page).getByRole('button', { name: 'Сохранить в клиенты' }).click();
  await section(page, 'Клиенты');
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(column('Новый')).toContainText(SALON);
  await page.getByRole('combobox', { name: `Этап: ${SALON}` }).selectOption({ label: 'Связался' });
  await expect(column('Связался')).toContainText(SALON);
  await expect(column('Новый')).not.toContainText(SALON);

  await page.getByRole('button', { name: SALON }).click();
  await panel(page).getByLabel('Дата', { exact: true }).fill(day(-2));
  await panel(page).getByLabel('Что сделать').fill('позвонить после обеда');
  await panel(page).getByLabel('Заметки').fill('=СУММ(A1)');
  await panel(page).getByRole('button', { name: 'Закрыть' }).click();
  await expect(panel(page)).toHaveCount(0);

  await section(page, 'Сегодня');
  await expect(page.getByRole('region', { name: 'Просроченные шаги' })).toContainText('позвонить после обеда');
  await page.getByRole('button', { name: SALON }).click();
  await panel(page).getByLabel('Дата', { exact: true }).fill(day(0));
  await panel(page).getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.getByRole('region', { name: 'На сегодня' })).toContainText(SALON);

  await page.reload();
  await section(page, 'Клиенты');
  await expect(column('Связался')).toContainText(SALON);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Скачать CSV' }).click()]);
  const csv = readFileSync(await download.path(), 'utf8');
  expect(csv.startsWith('﻿')).toBe(true);
  expect(csv).toContain(`"'=СУММ(A1)"`);
  expect(writes).toEqual([]);
  expect(external).toEqual([]);
});

test('согласие: предупреждение, запись и осознанное подтверждение', async ({ page }) => {
  await openCard(page);
  const email = card(page).getByRole('button', { name: /^Почта:/ });
  await email.click();
  const warning = card(page).getByRole('group', { name: /Прежде чем написать: Почта/ });
  await expect(warning).toContainText('Нужно согласие получателя.');
  await expect(warning.getByRole('button', { name: 'Открыть: Почта' })).toBeDisabled();
  await warning.getByRole('checkbox', { name: /Понимаю, что согласия у меня нет/ }).check();
  await warning.getByRole('button', { name: 'Открыть: Почта' }).click();
  await expect(card(page).getByText('В демо ссылки вымышленные и не открываются.').last()).toBeVisible();

  await warning.getByRole('button', { name: 'Сохранить в клиенты и записать согласие' }).click();
  await expect(card(page).getByText('Заполните дату и то, как получено согласие.')).toBeVisible();
  await warning.getByLabel('Как получено').fill('сам попросил по телефону');
  await warning.getByRole('button', { name: 'Сохранить в клиенты и записать согласие' }).click();
  await expect(warning).toHaveCount(0);
  await expect(card(page).getByText(/Согласие записано .*: сам попросил по телефону/)).toBeVisible();
  await email.click();
  await expect(card(page).getByRole('group', { name: /Прежде чем написать/ })).toHaveCount(0);
});

test('«не связываться» блокирует связь, тексты и черновик', async ({ page }) => {
  await saveAndOpen(page);
  await expect(panel(page).getByRole('button', { name: 'Сделать по шаблону' })).toBeVisible();
  await panel(page).getByRole('checkbox', { name: 'Не связываться' }).check();
  await expect(panel(page).getByText('Отмечено «не связываться»: кнопки связи заблокированы.')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: /^(Почта|WhatsApp|Telegram):/ })).toHaveCount(0);
  await expect(panel(page).locator('a[href^="tel:"], a[href^="mailto:"]')).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: 'Сделать по шаблону' })).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: 'Сделать черновик по шаблону' })).toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Закрыть' }).click();
  await expect(card(page).locator('a[href^="tel:"]')).toHaveCount(0);
  await expect(card(page).getByRole('button', { name: /^(Почта|WhatsApp|Telegram):/ })).toHaveCount(0);
});

for (const width of [1440, 375]) {
  test(`флажки и переключатели обычного размера, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await saveAndOpen(page);
    await panel(page).getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
    const controls = panel(page).locator('input[type=radio], input[type=checkbox]');
    await expect(panel(page).getByRole('radio', { name: 'Две колонки' })).toBeVisible();
    for (const control of await controls.all()) {
      const box = (await control.boundingBox())!;
      expect(Math.max(box.width, box.height)).toBeLessThanOrEqual(24);
    }
  });
}

test('текст по шаблону и листовка с QR', async ({ page, external }) => {
  await saveAndOpen(page);
  await panel(page).getByRole('combobox', { name: 'Язык', exact: true }).selectOption('ru');
  await panel(page).getByRole('button', { name: 'Сделать по шаблону' }).click();
  await expect(panel(page).getByText('Это шаблон.').first()).toBeVisible();
  await expect(panel(page).getByRole('textbox', { name: 'Текст', exact: true })).toHaveValue(/не нашёл отдельного сайта/);
  await expect(panel(page).getByRole('button', { name: 'Написать с Gemini' })).toHaveCount(0);

  await panel(page).getByRole('button', { name: 'Закрыть' }).click();
  await section(page, 'Клиенты');
  await page.getByText('Мои контакты и настройки').click();
  await page.getByLabel('Ваш сайт или портфолио (https://…)').fill('https://portfolio.example/');
  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  await page.getByRole('button', { name: SALON }).click();
  await panel(page).getByLabel('Что написать').selectOption('flyer');
  await panel(page).getByRole('button', { name: 'Сделать по шаблону' }).click();
  const flyer = panel(page).frameLocator('iframe[title="Как будет выглядеть листовка"]');
  await expect(flyer.getByRole('img', { name: 'QR' })).toBeVisible();
  await expect(flyer.locator('h1')).toContainText('Лунная прядь');
  expect(external).toEqual([]);
});

test('черновик сайта: предпросмотр, правка, оформление и экспорт', async ({ page, external }) => {
  await saveAndOpen(page);
  await panel(page).getByRole('combobox', { name: 'Язык сайта' }).selectOption('ru');
  await panel(page).getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
  const frame = panel(page).locator('iframe[title="Предпросмотр сайта"]');
  await expect(frame).toHaveAttribute('sandbox', '');
  const site = panel(page).frameLocator('iframe[title="Предпросмотр сайта"]');
  await expect(site.getByText(/Неофициальный концепт/)).toBeVisible();
  await panel(page).getByLabel('Заголовок', { exact: true }).fill('<b>Мой салон</b>');
  await expect(site.locator('h1')).toHaveText('<b>Мой салон</b>');
  await panel(page).getByRole('radio', { name: 'Крупный' }).check();
  await panel(page).getByRole('button', { name: 'Компьютер' }).click();
  await expect(panel(page).getByRole('button', { name: 'Компьютер' })).toHaveAttribute('aria-pressed', 'true');

  const [download] = await Promise.all([page.waitForEvent('download'), panel(page).getByRole('button', { name: 'Скачать HTML' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^concept-[a-z0-9-]+\.html$/);
  const html = readFileSync(await download.path(), 'utf8');
  expect(html).toContain('&lt;b&gt;Мой салон&lt;/b&gt;');
  expect(html).toContain('noindex');
  expect(html).not.toMatch(/<script|<link|<img|src=/);

  await page.reload();
  await section(page, 'Клиенты');
  await page.getByRole('button', { name: SALON }).click();
  await expect(panel(page).getByLabel('Заголовок', { exact: true })).toHaveValue('<b>Мой салон</b>');
  await expect(panel(page).getByRole('radio', { name: 'Крупный' })).toBeChecked();
  expect(external).toEqual([]);
});

test('удалённый клиент не возвращается в поиск', async ({ page }) => {
  await saveAndOpen(page);
  await panel(page).getByRole('button', { name: 'Удалить клиента' }).click();
  await panel(page).getByRole('button', { name: 'Да, удалить навсегда' }).click();
  await expect(panel(page)).toHaveCount(0);
  await page.reload();
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole('searchbox').fill(SALON);
  await expect(rows(page)).toHaveCount(0);
});

test.describe('телефон 375 px', () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });
  test('клиенты, карточка клиента и «Сегодня» без прокрутки вбок', async ({ page }) => {
    await saveAndOpen(page);
    await panel(page).getByRole('button', { name: /^Почта:/ }).click();
    await panel(page).getByRole('button', { name: 'Сделать по шаблону' }).click();
    await panel(page).getByRole('button', { name: 'Сделать черновик по шаблону' }).click();
    await expect(panel(page).locator('iframe[title="Предпросмотр сайта"]')).toBeVisible();
    const inside = () => panel(page).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(await inside()).toBeLessThanOrEqual(0);
    await panel(page).getByRole('button', { name: 'Закрыть' }).click();
    for (const name of ['Клиенты', 'Сегодня'] as const) {
      await section(page, name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
  });
});

const reopen = async (page: Page, name = SALON) => {
  await page.reload();
  await section(page, 'Клиенты');
  await page.getByRole('button', { name }).click();
  await expect(panel(page)).toBeVisible();
};
const headline = (page: Page) => panel(page).getByLabel('Заголовок', { exact: true });
const textBody = (page: Page) => panel(page).getByRole('textbox', { name: 'Текст', exact: true });
const makeDraft = (page: Page) => panel(page).getByRole('button', { name: 'Сделать черновик по шаблону' }).click();

test('«Вернуть прежний» переживает закрытие карточки', async ({ page }) => {
  await saveAndOpen(page);
  await makeDraft(page);
  await headline(page).fill('Мои правки');
  await panel(page).getByRole('button', { name: 'Сделать заново по шаблону' }).click();
  await expect(headline(page)).toHaveValue(SALON);
  await reopen(page);
  await panel(page).getByRole('button', { name: 'Вернуть прежний черновик' }).click();
  await expect(headline(page)).toHaveValue('Мои правки');
  await reopen(page);
  await expect(headline(page)).toHaveValue('Мои правки');
});

test('правки черновика не теряются при закрытии по Escape', async ({ page }) => {
  await saveAndOpen(page);
  await makeDraft(page);
  await headline(page).focus();
  await headline(page).fill('Набрано перед Escape');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await reopen(page);
  await expect(headline(page)).toHaveValue('Набрано перед Escape');

  await panel(page).getByRole('button', { name: 'Убрать раздел 3' }).click();
  await panel(page).getByRole('button', { name: 'Закрыть' }).click();
  await reopen(page);
  await expect(panel(page).getByLabel('Раздел 2: название')).toBeVisible();
  await expect(panel(page).getByLabel('Раздел 3: название')).toHaveCount(0);
});

test('черновик, не прошедший проверку, не даёт молча закрыть карточку', async ({ page }) => {
  await saveAndOpen(page);
  await makeDraft(page);
  await headline(page).fill('');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('alert')).toContainText('Не сохранено');
  await panel(page).getByRole('button', { name: 'Закрыть' }).click();
  await expect(panel(page)).toBeVisible();
  await headline(page).fill('Исправлено');
  await panel(page).getByRole('button', { name: 'Закрыть' }).click();
  await expect(panel(page)).toHaveCount(0);
});

test('тексты и правки в них сохраняются у клиента', async ({ page }) => {
  await saveAndOpen(page);
  await panel(page).getByRole('combobox', { name: 'Язык', exact: true }).selectOption('ru');
  await panel(page).getByRole('button', { name: 'Сделать по шаблону' }).click();
  await textBody(page).fill('Мой вариант сообщения');
  await page.keyboard.press('Escape');
  await reopen(page);
  await expect(textBody(page)).toHaveValue('Мой вариант сообщения');

  await panel(page).getByLabel('Что написать').selectOption('visit');
  await expect(textBody(page)).toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Сделать по шаблону' }).click();
  await panel(page).getByLabel('Что написать').selectOption('message');
  await expect(textBody(page)).toHaveValue('Мой вариант сообщения');

  await panel(page).getByRole('button', { name: 'Сделать по шаблону' }).click();
  await expect(textBody(page)).toHaveValue(/отдельного сайта/);
  await panel(page).getByRole('button', { name: 'Вернуть прежний текст' }).click();
  await expect(textBody(page)).toHaveValue('Мой вариант сообщения');
});
