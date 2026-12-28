import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import type { APIRequestContext } from '@playwright/test';
import { openDatabase } from '../src/lib/db/index.ts';
import { createRepo } from '../src/lib/db/repo.ts';
import type { Place } from '../src/lib/types.ts';
import { expect } from './fixtures.ts';

// Бизнес кладётся прямо в тестовую базу личного режима, поиск в интернете не нужен.
const PASSWORD = 'e2e-test-password';

function seedPlace(dir: string): Place {
  const n = randomInt(100000, 999999);
  const place: Place = {
    id: randomUUID(), aliases: [], name: `Тестовая пекарня ${n}`, altNames: [], lat: 46 + n / 1e6, lon: 28 + n / 1e6,
    category: 'bakery', basicCategory: 'bakery', categoryGroup: 'food_and_drink',
    address: { street: null, locality: 'Кишинёв', region: null, postcode: null, country: 'MD' },
    phones: [{ value: `+373 00 ${n}`, source: 'test' }], emails: [{ value: `b${n}@example.com`, source: 'test' }],
    websites: [], socials: [], brand: null, confidence: 0.9, operatingStatus: null, sources: ['test'], osmId: null,
  };
  const db = openDatabase(path.join(dir, 'leadmap.db'));
  createRepo(db).savePlaces([{ place, isChain: false }]);
  db.close();
  return place;
}

export async function savedClient(api: APIRequestContext, dir = process.env.LEADMAP_E2E_CRM_DIR!) {
  const setup = await api.post('/api/auth/setup', { data: { password: PASSWORD } });
  if (!setup.ok()) expect((await api.post('/api/auth/login', { data: { password: PASSWORD } })).ok()).toBe(true);
  const place = seedPlace(dir);
  const { client } = await (await api.post('/api/clients', { data: { placeId: place.id } })).json();
  return { place, id: client.id as string };
}
