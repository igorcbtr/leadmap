import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo } from '@/lib/db/repo.ts';
import { AreaTooLarge, createSearchService } from '@/lib/search/service.ts';
import type { OsmSource, PlaceSource } from '@/lib/sources/types.ts';
import type { Area } from '@/lib/types.ts';
import { contact, place } from './helpers.ts';

const area: Area = {
  id: 'a', name: 'Тест', kind: 'city', bbox: [28.8, 47, 28.9, 47.1],
  geometry: { type: 'Polygon', coordinates: [[[28.8, 47], [28.85, 47], [28.85, 47.1], [28.8, 47.1], [28.8, 47]]] },
};
const places = [place({ id: 'in' }), place({ id: 'outside-polygon', name: 'Другой', lon: 28.88 })];

function setup(patch: { overture?: Partial<PlaceSource>; osm?: OsmSource | null } = {}) {
  const repo = createRepo(openDatabase(':memory:'));
  const overture = {
    release: vi.fn(async () => '2026-12-16.0'),
    places: vi.fn<PlaceSource['places']>(patch.overture?.places ?? (async () => places)),
  };
  const osm = patch.osm === undefined ? vi.fn<OsmSource>(async () => ({ places: [], failed: 0, total: 4, reason: null })) : patch.osm;
  const service = createSearchService({ repo, overture, osm, maxAreaKm2: 3000, osmMaxAreaKm2: 700, minConfidence: 0.6 });
  const search = async (force = false) => {
    const id = service.start(area, force);
    await service.wait(id);
    return service.snapshot(id)!;
  };
  return { repo, overture, osm, service, search };
}

describe('поиск', () => {
  it('изменённая запись попадает в следующий опрос готового списка', async () => {
    const { service, search } = setup();
    const done = await search();
    service.update([{ ...done.leads![0], name: 'С отметкой' }]);
    const next = service.snapshot(done.id, done.version)!;
    expect([next.version, next.leads?.map((l) => l.name)]).toEqual([done.version + 1, ['С отметкой']]);
  });
  it('отсекает по границе и сохраняет записи для карточки и проверки', async () => {
    const { repo, search } = setup();
    const result = await search();
    expect(result.phase).toBe('done');
    expect(result.leads!.map((l) => l.id)).toEqual(['in']);
    expect(repo.getPlace('in')?.place.name).toBe('Salon Aurora');
  });
  it('повторный поиск берётся из кэша без обращения к источникам, «Обновить» идёт заново', async () => {
    const { overture, osm, search } = setup();
    await search();
    const second = await search();
    expect([second.fromCache, second.total, overture.places.mock.calls.length]).toEqual([true, 1, 1]);
    expect(osm).toHaveBeenCalledTimes(1);
    await search(true);
    expect(overture.places).toHaveBeenCalledTimes(2);
  });
  it.each([
    ['отключён', null, 'skipped'],
    ['отвечает отказом', (async () => ({ places: [], failed: 4, total: 4, reason: 'busy' })) as OsmSource, 'failed'],
    ['падает', (async () => Promise.reject(new Error('boom'))) as OsmSource, 'failed'],
  ])('OSM %s: поиск всё равно работает', async (_name, osm, state) => {
    const result = await setup({ osm }).search();
    expect([result.phase, result.total, result.osm.state, result.error]).toEqual(['done', 1, state, null]);
  });
  it('сайт из OSM меняет статус', async () => {
    const osm: OsmSource = async () => ({
      places: [place({ id: 'osm:n1', sources: ['OSM'], osmId: 'osm:n1', websites: [contact('aurora.example')] })],
      failed: 0, total: 1, reason: null,
    });
    const result = await setup({ osm }).search();
    expect(result.leads![0].status).toBe('HAS_SITE');
    expect(result.version).toBe(2);
  });
  it('отметка переживает новый поиск', async () => {
    const { repo, search } = setup();
    await search();
    repo.setMark('in', 'no_site', null);
    expect((await search(true)).leads![0].status).toBe('CONFIRMED_NO_SITE');
  });
  it('сбой Overture: понятная ошибка', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await setup({ overture: { places: async () => Promise.reject(new Error('S3')) } }).search();
    expect(result).toMatchObject({ phase: 'error', total: 0 });
    expect(result.error).toBe('overture');
  });
  it('отмена прерывает долгий запрос', async () => {
    const hang: PlaceSource['places'] = (_b, _r, _c, signal) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    const { service } = setup({ overture: { places: hang } });
    const id = service.start(area);
    await new Promise((resolve) => setTimeout(resolve, 20));
    service.cancel(id);
    await service.wait(id);
    expect(service.snapshot(id)!.phase).toBe('cancelled');
  });
  it('слишком большая область', () => {
    expect(() => setup().service.start({ ...area, bbox: [20, 40, 30, 50] })).toThrow(AreaTooLarge);
  });
});
