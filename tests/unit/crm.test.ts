import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { deleteClient, patchClient, saveClient } from '@/lib/crm/actions.ts';
import { csvCell, toCsv } from '@/lib/crm/csv.ts';
import { withoutSuppressed } from '@/lib/crm/fingerprint.ts';
import { identityIndex } from '@/lib/crm/identity.ts';
import { applyPatch, createClient, notifyBy, todayLists } from '@/lib/crm/model.ts';
import { patchSchema, settingsSchema } from '@/lib/crm/schema.ts';
import { migration, openDatabase, SCHEMA_VERSION } from '@/lib/db/index.ts';
import { createRepo } from '@/lib/db/repo.ts';
import { createSearchService } from '@/lib/search/service.ts';
import type { Area } from '@/lib/types.ts';
import { contact, lead, place } from './helpers.ts';

const NOW = '2026-12-28T10:00:00.000Z';
const business = place({ id: 'a1', name: 'Salon Aurora', phones: [contact('+373 22 123 456')], emails: [contact('hello@aurora-salon.example')] });

function setup() {
  const repo = createRepo(openDatabase(':memory:'));
  repo.savePlaces([{ place: business, isChain: false }]);
  return repo;
}

describe('узнавание бизнеса', () => {
  const find = identityIndex([business], (p) => p);
  it.each([
    ['новый идентификатор, то же название и место', place({ id: 'x', name: 'Salon Aurora', lat: 47.0105 })],
    ['переименован, телефон и дом те же', place({ id: 'x', name: 'Beauty Point', phones: [contact('022123456')] })],
    ['переехал на километр, название и телефон те же', place({ id: 'x', name: 'Salon Aurora', lat: 47.019, phones: [contact('+37322123456')] })],
    ['склеен с другой записью', place({ id: 'x', name: 'Другое', aliases: ['a1'], lat: 48 })],
  ])('%s', (_name, other) => {
    expect(find(other)).toBe(business);
  });
  it.each([
    ['тот же салон в другом конце города', place({ id: 'x', name: 'Salon Aurora', lat: 47.06, lon: 28.9 })],
    ['сосед по дому', place({ id: 'x', name: 'Барбершоп Север' })],
  ])('%s: это другой бизнес', (_name, other) => {
    expect(find(other)).toBeUndefined();
  });
  it('кириллица вместо латиницы и новый телефон', () => {
    const latin = place({ id: '1', name: 'Melicia' });
    expect(identityIndex([latin], (p) => p)(place({ id: '2', name: 'Мелиция', phones: [contact('+373 00 100 100')] }))).toBe(latin);
  });
  it('одинаковое общее название рядом не связывает две аптеки', () => {
    const one = place({ id: '1', name: 'Аптека' });
    expect(identityIndex([one], (p) => p)(place({ id: '2', name: 'Аптека' }))).toBeUndefined();
  });
});

describe('клиенты', () => {
  it('сохраняется копия из базы, повторное сохранение и новый идентификатор не плодят клиентов', () => {
    const repo = setup();
    const client = saveClient(repo, 'a1', NOW)!;
    expect([client.stage, client.lead.name, client.history.map((h) => h.kind)]).toEqual(['new', 'Salon Aurora', ['saved']]);
    repo.savePlaces([{ place: { ...business, id: 'a2' }, isChain: false }]);
    expect(saveClient(repo, 'a2', NOW)!.id).toBe(client.id);
    expect(saveClient(repo, 'нет такого', NOW)).toBeNull();
    expect(repo.clients()).toHaveLength(1);
  });

  it('изменения попадают в историю, а пустое изменение ничего не пишет', () => {
    const client = createClient(lead(), 'c1', NOW);
    const next = applyPatch(client, { stage: 'contacted', notes: 'звонил', nextDate: '2027-01-05', doNotContact: true, consent: { date: '2026-12-28', how: 'устно' } }, NOW);
    expect(next.history.map((h) => h.kind)).toEqual(['saved', 'stage', 'notes', 'next', 'dncOn', 'consent']);
    expect(applyPatch(next, { stage: 'contacted', notes: 'звонил' }, NOW)).toBe(next);
  });

  it('очистка результатов поиска старше 30 дней клиента не ломает', () => {
    const repo = setup();
    const client = saveClient(repo, 'a1', NOW)!;
    vi.useFakeTimers({ now: Date.now() + 40 * 86_400_000 });
    repo.savePlaces([{ place: place({ id: 'other', name: 'Другой' }), isChain: false }]);
    vi.useRealTimers();
    expect(repo.getPlace('a1')).toBeNull();
    expect(patchClient(repo, client.id, { stage: 'deal' })!.lead.phones[0].value).toBe('+373 22 123 456');
  });

  it('удаление стирает данные и оставляет только хэши, бизнес не возвращается даже с новым идентификатором', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'leadmap-crm-'));
    const file = path.join(dir, 'db.sqlite');
    const db = openDatabase(file);
    const repo = createRepo(db);
    const area: Area = { id: 'a', name: 'Т', kind: 'city', bbox: [28.8, 47, 28.9, 47.1], geometry: null };
    let current = business;
    const service = createSearchService({
      repo,
      overture: { release: async () => 'r', places: async () => [current] },
      osm: null, maxAreaKm2: 3000, osmMaxAreaKm2: 700, minConfidence: 0.6,
    });
    const search = async (force = false) => {
      const id = service.start(area, force);
      await service.wait(id);
      return { id, leads: service.snapshot(id)!.leads ?? [] };
    };
    const first = await search();
    expect(first.leads).toHaveLength(1);
    const client = saveClient(repo, 'a1')!;
    repo.setMark('a1', 'no_site', null);
    expect(deleteClient(repo, client.id)).toBe(true);
    service.forget();
    expect(service.snapshot(first.id)!.total).toBe(0);
    expect([repo.clients(), repo.getPlace('a1'), repo.history().marks.size]).toEqual([[], null, 0]);

    // Новый выпуск источника: другой идентификатор и чуть другая запись.
    current = place({ id: 'new-id', name: 'Salon "Aurora" SRL', phones: [contact('022 12 34 56')], lat: 47.0101 });
    expect((await search(true)).leads).toEqual([]);
    expect(saveClient(repo, 'new-id')).toBeNull();
    expect(withoutSuppressed(repo, [place({ id: 'z', name: 'Барбершоп Север' })])).toHaveLength(1);

    db.close();
    const raw = readFileSync(file).toString('latin1') + readFileSync(file).toString('utf8');
    for (const secret of ['Aurora', 'aurora', '123456', '123 456', 'hello@']) expect(raw).not.toContain(secret);
    rmSync(dir, { recursive: true });
  });

  it('база этапа 1 открывается без потерь', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'leadmap-v1-'));
    const file = path.join(dir, 'leadmap.db');
    const old = new DatabaseSync(file);
    old.exec(`${migration(0)}; PRAGMA user_version = 1;`);
    old.prepare('INSERT INTO meta VALUES (?, ?)').run('password', 'scrypt$x$y');
    old.prepare('INSERT INTO places VALUES (?, ?, 0, ?)').run('a1', JSON.stringify(business), Date.now());
    old.prepare('INSERT INTO marks VALUES (?, ?, NULL, ?)').run('a1', 'closed', NOW);
    old.close();
    const db = openDatabase(file);
    const repo = createRepo(db);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(SCHEMA_VERSION);
    expect([repo.getMeta('password'), repo.getPlace('a1')?.place.name, repo.history().marks.get('a1')?.mark]).toEqual(['scrypt$x$y', 'Salon Aurora', 'closed']);
    expect(saveClient(repo, 'a1')!.lead.mark?.mark).toBe('closed');
    db.close();
    openDatabase(file).close();
    rmSync(dir, { recursive: true });
  });
});

describe('«Сегодня» и срок уведомления', () => {
  it('срок: тот же день следующего месяца или его конец', () => {
    expect(notifyBy('2026-12-28T10:00:00')).toBe('2027-01-28');
    expect(notifyBy('2027-01-31T10:00:00')).toBe('2027-02-28');
  });
  it('просроченные, сегодняшние и уведомления', () => {
    const make = (id: string, patch: Parameters<typeof applyPatch>[1], created = NOW) => applyPatch(createClient(lead(), id, created), patch, NOW);
    const lists = todayLists(
      [
        make('late', { nextDate: '2026-12-20' }),
        make('now', { nextDate: '2026-12-28' }),
        make('later', { nextDate: '2026-12-29' }),
        make('refused', { nextDate: '2026-12-20', stage: 'rejected' }),
        make('dnc', { nextDate: '2026-12-20', doNotContact: true }),
        make('old', {}, '2026-12-01T10:00:00'),
        make('told', { notifiedAt: '2026-12-02' }, '2026-12-01T10:00:00'),
      ],
      '2026-12-28',
    );
    expect(lists.overdue.map((c) => c.id)).toEqual(['late']);
    expect(lists.today.map((c) => c.id)).toEqual(['now']);
    expect(lists.notify.map((c) => c.id)).toEqual(['old']);
  });
});

describe('CSV', () => {
  it.each(['=1+1', '+373', '-2', '@cmd', '\tx', '\r\nx', '\nx'])('формула %j обезврежена', (value) => {
    expect(csvCell(value)).toBe(`"'${value}"`);
  });
  it('кавычки удваиваются, есть BOM, разделитель «;»', () => {
    expect(csvCell('a "b"; c')).toBe('"a ""b""; c"');
    const client = applyPatch(createClient(lead({ name: '=HYPERLINK("x")', phones: [contact('+373 22 1')] }), 'c', NOW), { notes: 'Привет' }, NOW);
    const csv = toCsv([client], 'ru');
    expect(csv.startsWith('\ufeff"Название";')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"'+373 22 1"`);
    expect(csv).toContain('"Привет"');
    expect(toCsv([], 'ru').split('\r\n')).toHaveLength(2);
  });
});

describe('что принимает сервер', () => {
  it('лишние поля и неверные даты отклоняются', () => {
    expect(patchSchema.safeParse({ stage: 'deal' }).success).toBe(true);
    for (const bad of [{ lead: {} }, { nextDate: '05.01.2027' }, { stage: 'x' }, { consent: { date: '2026-12-28', how: '' } }]) {
      expect(patchSchema.safeParse(bad).success).toBe(false);
    }
    const sender = { name: '', phone: '', email: '', link: 'javascript:alert(1)' };
    expect(settingsSchema.safeParse({ sender, aiLimitUsd: 1 }).success).toBe(false);
  });
});
