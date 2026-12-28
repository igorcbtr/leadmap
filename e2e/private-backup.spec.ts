import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.ts';
import { savedClient } from './private-data.ts';

const dir = () => process.env.LEADMAP_E2E_BACKUP_DIR!;

test('скачать копию, изменить всё, восстановить после подтверждения', async ({ page, external }) => {
  const api = page.request;
  const { place, id } = await savedClient(api, dir());
  expect((await api.patch(`/api/clients/${id}`, { data: { notes: 'заметка из копии' } })).ok()).toBe(true);

  const open = async () => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Разделы' }).getByRole('button', { name: 'Клиенты' }).click();
    await page.getByText('Резервная копия', { exact: true }).click();
  };
  await open();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Скачать копию' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^leadmap-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();
  const copy = readFileSync(file, 'utf8');
  expect(copy).toContain('заметка из копии');
  expect(copy).not.toMatch(/scrypt|password|token_hash|GEMINI|e2e-test-password/i);

  await api.patch(`/api/clients/${id}`, { data: { notes: 'после копии', stage: 'deal' } });
  await open();
  const chooser = page.getByLabel('Файл копии');

  // Неверный файл: понятное сообщение, ничего не меняется.
  await chooser.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"другое"}') });
  await expect(page.getByRole('alert').filter({ hasText: 'Это не файл копии' })).toBeVisible();
  // Похожий на копию, но испорченный: отклоняет сервер.
  const broken = JSON.parse(copy) as { clients: { stage: string }[] };
  broken.clients[0].stage = 'нет такого';
  await chooser.setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) });
  await page.getByRole('button', { name: 'Да, восстановить' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Ничего не изменено' })).toBeVisible();
  const notes = async () => (await (await api.get('/api/clients')).json()).clients.find((c: { id: string }) => c.id === id)?.notes;
  expect(await notes()).toBe('после копии');

  // Отмена тоже ничего не меняет.
  await chooser.setInputFiles(file);
  await expect(page.getByText(/Клиенты, настройки и отметки будут заменены/)).toBeVisible();
  await page.getByRole('button', { name: 'Отмена' }).click();
  expect(await notes()).toBe('после копии');

  await chooser.setInputFiles(file);
  await page.getByRole('button', { name: 'Да, восстановить' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Восстановлено клиентов' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Новый', exact: true })).toContainText(place.name);
  expect(await notes()).toBe('заметка из копии');

  // Прежнее состояние лежит рядом с базой, только для владельца, и исчезает вместе с удалённым клиентом.
  const before = path.join(dir(), 'before-restore.json');
  expect(readFileSync(before, 'utf8')).toContain('после копии');
  expect(statSync(before).mode & 0o777).toBe(0o600);
  expect((await api.delete(`/api/clients/${id}`)).ok()).toBe(true);
  expect(existsSync(before)).toBe(false);

  // Удалённый после копии клиент из неё не возвращается.
  await open();
  await page.getByLabel('Файл копии').setInputFiles(file);
  await page.getByRole('button', { name: 'Да, восстановить' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Не возвращены удалённые вами ранее: 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: place.name })).toHaveCount(0);
  expect(external).toEqual([]);
});

test('без входа копию не получить и не подменить', async ({ request }) => {
  expect((await request.get('/api/backup')).status()).toBe(401);
  expect((await request.post('/api/backup', { data: {} })).status()).toBe(401);
});
