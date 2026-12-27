import { describe, expect, it } from 'vitest';
import { dedupe, matchOsm } from '@/lib/leads/dedupe.ts';
import { nameSimilarity } from '@/lib/leads/names.ts';
import { contact, place } from './helpers.ts';

/** Сдвиг на север в метрах. */
const north = (meters: number) => 47.01 + meters / 111_320;
const osm = (patch: object) => place({ id: 'osm:n1', sources: ['OSM'], osmId: 'osm:n1', confidence: null, ...patch });

describe('названия', () => {
  it.each([
    ['Ламинта', 'Laminta'],
    ['Аптека «Мелиция»', 'Farmacia Melicia SRL'],
    ['Toby’s Pizza', 'Tobys Pizza'],
    ['S.R.L. „Mărgică”', 'Margica'],
    ['SKYFOX BarberShop', 'Sky Fox'],
    ['Vek Ferestre', 'Vek Ferestre | Usi glisante'],
  ])('%s = %s', (a, b) => expect(nameSimilarity(a, b)).toBeGreaterThanOrEqual(0.62));
  it.each([
    ['Laminta', 'Dulaminta Cofetarie'],
    ['Alimentara', 'Nordalis Dent'],
    ['Салон Аврора', 'Салон Ромашка'],
  ])('%s ≠ %s', (a, b) => expect(nameSimilarity(a, b)).toBeLessThan(0.62));
});

describe('дубли и сопоставление', () => {
  it('близкие записи с похожим названием объединяются, контакты складываются', () => {
    const [merged, ...rest] = dedupe([
      place({ id: 'a', confidence: 0.7, phones: [contact('022 12-34-56')] }),
      place({ id: 'b', confidence: 0.9, name: 'Aurora salon', lat: north(30), phones: [contact('+373 22 123456')], websites: [contact('a.example')] }),
    ]);
    expect(rest).toHaveLength(0);
    expect([merged.id, merged.aliases, merged.phones.length, merged.websites.length]).toEqual(['b', ['a'], 1, 1]);
  });
  it('одинаковые названия далеко друг от друга остаются разными', () => {
    expect(dedupe([place({ id: 'a' }), place({ id: 'b', lat: north(500) })])).toHaveLength(2);
  });
  it('пара из OSM находится по кириллице и расстоянию и приносит сайт', () => {
    const result = matchOsm([place({ name: 'Farmacia Melicia' })], [osm({ name: 'Аптека Мелиция', lat: north(90), websites: [contact('melicia.example')] })]);
    expect([result.matched, result.added, result.places.length]).toEqual([1, 0, 1]);
    expect(result.places[0]).toMatchObject({ id: 'p1', osmId: 'osm:n1', sources: ['meta', 'OSM'] });
    expect(result.places[0].websites).toHaveLength(1);
  });
  it('тот же телефон позволяет совпасть чуть дальше', () => {
    const phones = [contact('+373 22 123456')];
    expect(matchOsm([place({ phones })], [osm({ lat: north(250), phones })]).matched).toBe(1);
  });
  it('без пары объект OSM добавляется сам', () => {
    expect(matchOsm([place()], [osm({ name: 'Совсем другое' })])).toMatchObject({ matched: 0, added: 1 });
  });
});
