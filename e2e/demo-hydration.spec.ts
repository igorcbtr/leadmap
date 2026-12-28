import { expect, test } from './fixtures.ts';

// Поиск, набранный до загрузки кода страницы, не должен ни перезагружать страницу, ни пропадать.
test('набранное в поиске до готовности не теряется', async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  const input = page.getByRole('textbox', { name: 'Город, район или адрес' });
  const submit = page.getByRole('button', { name: 'Найти' });
  await input.fill('Ботаника');
  await expect(submit).toBeDisabled();
  await input.press('Enter');
  await submit.click({ force: true });
  await page.waitForTimeout(500);
  expect(new URL(page.url()).search).toBe('');

  release();
  await expect(submit).toBeEnabled();
  await expect(input).toHaveValue('Ботаника');
  await submit.click();
  await expect(page.locator('.count strong')).toHaveText('Ботаника');
});
