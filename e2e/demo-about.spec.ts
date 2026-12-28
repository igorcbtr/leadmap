import { expect, test } from './fixtures.ts';

const LINKS = {
  OpenStreetMap: 'https://www.openstreetmap.org/copyright',
  OpenMapTiles: 'https://openmaptiles.org/',
  OpenFreeMap: 'https://openfreemap.org/',
  'Overture Maps': 'https://docs.overturemaps.org/attribution/',
};

test('источники названы со ссылками, из приложения есть путь в «О проекте» и обратно', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('.attribution');
  for (const [name, url] of Object.entries(LINKS)) await expect(footer.getByRole('link', { name })).toHaveAttribute('href', url);

  await footer.getByRole('link', { name: 'О проекте' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'О проекте' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Замеры' })).toBeVisible();
  for (const [name, url] of Object.entries(LINKS)) await expect(page.getByRole('link', { name })).toHaveAttribute('href', url);

  await page.getByRole('button', { name: 'EN: Switch to English' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/\p{Script=Cyrillic}{3}/u);
  await page.getByRole('link', { name: 'Back to the app' }).click();
  await expect(page.locator('button[data-lead]').first()).toBeVisible();
});
