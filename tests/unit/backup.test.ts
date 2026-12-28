import { beforeEach, describe, expect, it } from 'vitest';
import { deleteClient, patchClient, refreshClientLeads } from '@/lib/crm/actions.ts';
import { backupSchema, buildBackup, restoreBackup, type Backup } from '@/lib/crm/backup.ts';
import { createClient, newer, type Client, type Patch } from '@/lib/crm/model.ts';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo, type Repo } from '@/lib/db/repo.ts';
import { demoSeed } from '@/lib/demo/seed.ts';
import { templateDraft } from '@/lib/site/content.ts';
import { contact, lead } from './helpers.ts';

const NOW = '2026-12-28T10:00:00.000Z';
const fresh = () => createRepo(openDatabase(':memory:'));
const person = (id: string, phone: string) => createClient(lead({ id: `p-${id}`, name: `Фирма ${id}`, phones: [contact(phone)] }), id, NOW);

let repo: Repo;
const patch = (id: string, change: Patch) => patchClient(repo, id, change, NOW)!;
/** Как при настоящем восстановлении: через файл и проверку. */
const file = (from: Repo = repo): Backup => backupSchema.parse(JSON.parse(JSON.stringify(buildBackup(from, NOW))));

beforeEach(() => {
  repo = fresh();
  repo.saveClient(person('a', '+373 00 111111'));
  repo.saveClient(person('b', '+373 00 222222'));
  repo.setMark('p-z', 'has_site', 'https://z.example');
  repo.addCheck('p-z', { url: 'https://z.example/', outcome: 'ok', detail: null, at: NOW });
});

describe('копия', () => {
  it('переносит клиентов, настройки, отметки и проверки без потерь', () => {
    patch('a', { notes: 'заметка', stage: 'replied', nextDate: '2027-01-02', consent: { date: '2026-12-28', how: 'сам' } });
    patch('a', { newDraft: templateDraft(lead(), 'ru') });
    patch('a', { newDraft: templateDraft(lead(), 'en') });
    patch('a', { newText: { kind: 'message', lang: 'ru', headline: '', body: 'первый', source: 'template' } });
    patch('a', { newText: { kind: 'message', lang: 'ru', headline: '', body: 'второй', source: 'gemini' } });
    const target = fresh();
    expect(restoreBackup(target, file())).toEqual({ clients: 2, skipped: 0 });
    expect(buildBackup(target, NOW)).toEqual(buildBackup(repo, NOW));
  });

  it('примеры демо проходят проверку и не теряют поля', () => {
    for (const lang of ['ru', 'en'] as const) {
      const { clients, settings } = demoSeed(lang, new Date(NOW));
      const source = fresh();
      for (const client of clients) source.saveClient(client);
      source.setMeta('settings', JSON.stringify(settings));
      expect(file(source).clients).toEqual(JSON.parse(JSON.stringify(source.clients())) as Client[]);
    }
  });

  it('в файле нет пароля, входов и расхода на ИИ', () => {
    repo.setMeta('password', 'scrypt$secret-hash');
    repo.addSession('secret-token-hash', Date.now() + 1000);
    const text = JSON.stringify(buildBackup(repo, NOW));
    expect(text).not.toContain('secret');
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'createdAt', 'clients', 'settings', 'marks', 'checks', 'suppressed']);
  });

  it.each([
    ['другой формат', { format: 'x' }],
    ['новая версия', { version: 2 }],
    ['клиент без полей', { clients: [{ id: 'a' }] }],
    ['два клиента с одним номером', { clients: [person('a', '1'), person('a', '2')] }],
    ['настройки с лишним', { settings: { sender: { name: '', phone: '', email: '', link: '' }, aiLimitUsd: 1, geminiKey: 'x' } }],
  ])('не принимает: %s', (_name, change) => {
    expect(backupSchema.safeParse({ ...buildBackup(repo, NOW), ...change }).success).toBe(false);
  });

  it('сбой посреди записи оставляет всё как было', () => {
    const copy = file();
    patch('a', { notes: 'после копии' });
    const before = buildBackup(repo, NOW);
    repo.addSuppressed = () => {
      throw new Error('диск');
    };
    expect(() => restoreBackup(repo, copy)).toThrow('диск');
    expect(buildBackup(repo, NOW)).toEqual(before);
  });

  it('удалённый после копии не возвращается, и список удалённых сохраняется', () => {
    const copy = file();
    deleteClient(repo, 'a');
    expect(restoreBackup(repo, copy)).toEqual({ clients: 1, skipped: 1 });
    expect(repo.clients().map((c) => c.id)).toEqual(['b']);
    expect(repo.suppressed().size).toBeGreaterThan(0);
  });

  it('список удалённых из копии переезжает на новую установку', () => {
    const old = person('a', '+373 00 111111');
    deleteClient(repo, 'a');
    const target = fresh();
    restoreBackup(target, file());
    expect(restoreBackup(target, { ...file(), clients: [old] })).toEqual({ clients: 0, skipped: 1 });
  });

  it('если списки удалённых с разной солью, действует здешний', () => {
    const other = fresh();
    other.saveClient(person('c', '+373 00 333333'));
    deleteClient(other, 'c');
    deleteClient(repo, 'a');
    const here = [...repo.suppressed()];
    restoreBackup(repo, { ...file(other), clients: [person('a', '+373 00 111111')] });
    expect([...repo.suppressed()]).toEqual(here);
    expect(repo.clients()).toEqual([]);
  });
});

describe('порядок версий клиента', () => {
  it('каждое изменение строго позже прежнего: в ту же миллисекунду и при часах, переведённых назад', () => {
    const first = patch('a', { notes: '1' }).updatedAt;
    const second = patch('a', { notes: '2' }).updatedAt;
    const third = patchClient(repo, 'a', { notes: '3' }, '2020-01-01T00:00:00.000Z')!.updatedAt;
    expect([NOW < first, first < second, second < third]).toEqual([true, true, true]);
  });
  it('без изменений версия не растёт', () => {
    expect(patch('a', { notes: '' }).updatedAt).toBe(NOW);
  });
  it('обновление записи бизнеса тоже новая версия', () => {
    const before = repo.getClient('a')!;
    refreshClientLeads(repo, [{ ...before.lead, name: 'Новое имя' }]);
    expect(Date.parse(repo.getClient('a')!.updatedAt)).toBeGreaterThan(Date.parse(before.updatedAt));
  });
  it('экран берёт более свежую из двух версий', () => {
    const old = repo.getClient('a')!;
    const next = patch('a', { notes: 'новее' });
    expect([newer(next, old), newer(old, next), newer(undefined, old)]).toEqual([next, next, old]);
  });
  it('восстановленный из копии клиент считается свежее того, что был на экране, и поздний ответ его не вернёт', () => {
    const copy = file();
    const onScreen = patch('a', { notes: 'после копии' });
    restoreBackup(repo, copy);
    const restored = repo.getClient('a')!;
    expect(restored.notes).toBe('');
    expect(newer(onScreen, restored)).toBe(restored);
    expect(newer(restored, onScreen)).toBe(restored);
    // Нетронутый после копии остаётся как в файле.
    expect(repo.getClient('b')!.updatedAt).toBe(NOW);
  });
});
