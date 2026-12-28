import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo } from '@/lib/db/repo.ts';
import { createNominatim, GeocoderUnavailable, toArea } from '@/lib/geocode/nominatim.ts';
import { bboxAreaKm2, inGeometry, splitBBox } from '@/lib/geo.ts';
import type { BBox } from '@/lib/types.ts';
import { createOsmSource, elementToPlace, overpassQuery } from '@/lib/sources/osm.ts';
import { fileIndexSql, filesFor, overtureSql, parseReleases, rowToPlace } from '@/lib/sources/overture.ts';
import { place } from './helpers.ts';

const repo = () => createRepo(openDatabase(':memory:'));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const result = {
  osm_type: 'relation', osm_id: 1, lat: '47.0', lon: '28.8', display_name: 'Кишинэу', addresstype: 'city',
  boundingbox: ['46.9', '47.1', '28.7', '29.0'] as [string, string, string, string],
};

describe('геометрия', () => {
  const square = { type: 'Polygon' as const, coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] };
  it('внутри, снаружи и в дыре', () => {
    expect([inGeometry(1, 1, square), inGeometry(11, 1, square), inGeometry(5, 5, square)]).toEqual([true, false, false]);
  });
  it('участки покрывают прямоугольник и не больше предела', () => {
    const tiles = splitBBox([28.7, 46.9, 29.0, 47.1], 160);
    expect(tiles.length).toBeGreaterThan(1);
    for (const tile of tiles) expect(bboxAreaKm2(tile)).toBeLessThanOrEqual(161);
  });
});

describe('файлы выпуска', () => {
  const file = (name: string) => `s3://overturemaps-us-west-2/release/2026-12-16.0/theme=places/type=place/${name}`;
  const index = [
    { file: file('a.parquet'), bbox: [20, 40, 30, 50] as BBox },
    { file: file('b.parquet'), bbox: [60, 40, 90, 55] as BBox },
  ];
  it('читаются только пересекающиеся с рамкой', () => {
    expect(filesFor(index, [28, 46, 29, 47])).toEqual([file('a.parquet')]);
    const sql = overtureSql([28, 46, 29, 47], '2026-12-16.0', 0.6, [file('a.parquet')]);
    expect(sql).toContain("read_parquet(['s3://");
    expect(sql).not.toContain('type=place/*');
    expect(fileIndexSql('2026-12-16.0')).toContain('parquet_metadata');
  });
  it('чужое имя файла в запрос не попадает', () => {
    for (const bad of ['s3://other/x.parquet', file("a'.parquet")]) {
      expect(() => overtureSql([28, 46, 29, 47], '2026-12-16.0', 0.6, [bad])).toThrow();
    }
  });
});

describe('хранение бизнесов', () => {
  it('старше 30 дней удаляются, кроме тех, где есть отметка или проверка', () => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01') });
    const store = repo();
    const item = (id: string) => ({ place: place({ id }), isChain: false });
    store.savePlaces([item('old'), item('marked'), item('checked')]);
    store.setMark('marked', 'no_site', null);
    store.addCheck('checked', { url: 'https://a.example/', outcome: 'ok', detail: null, at: '2026-01-01T00:00:00Z' });
    vi.setSystemTime(Date.parse('2026-02-15'));
    store.savePlaces([item('new')]);
    expect(['old', 'marked', 'checked', 'new'].map((id) => !!store.getPlace(id))).toEqual([false, true, true, true]);
    vi.useRealTimers();
  });
});

describe('Nominatim', () => {
  it('кэширует ответ и шлёт свой User-Agent', async () => {
    const fetchImpl = vi.fn(async () => json([result]));
    const geocoder = createNominatim({ url: 'https://n.test', userAgent: 'LeadMap/0.1', repo: repo(), fetchImpl, intervalMs: 0 });
    await geocoder.search('Кишинёв');
    const again = await geocoder.search('  кишинёв ');
    expect(again[0].bbox).toEqual([28.7, 46.9, 29.0, 47.1]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.searchParams.get('accept-language')).toBe('ru');
    expect((init.headers as Record<string, string>)['User-Agent']).toBe('LeadMap/0.1');
  });
  it('не чаще одного запроса за интервал, даже параллельно', async () => {
    const times: number[] = [];
    const fetchImpl = vi.fn(async () => (times.push(Date.now()), json([])));
    const geocoder = createNominatim({ url: 'https://n.test', userAgent: 'x', repo: repo(), fetchImpl, intervalMs: 120 });
    await Promise.all(['aa', 'bb', 'cc'].map((q) => geocoder.search(q)));
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(110);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(110);
  });
  it('по умолчанию интервал не меньше секунды', async () => {
    const { NOMINATIM_INTERVAL_MS } = await import('@/lib/geocode/nominatim.ts');
    expect(NOMINATIM_INTERVAL_MS).toBeGreaterThanOrEqual(1000);
  });
  it('сбой сервера даёт понятную ошибку и не кэшируется', async () => {
    const fetchImpl = vi.fn(async () => json({}, 503));
    const geocoder = createNominatim({ url: 'https://n.test', userAgent: 'x', repo: repo(), fetchImpl, intervalMs: 0 });
    await expect(geocoder.search('aa')).rejects.toBeInstanceOf(GeocoderUnavailable);
    await expect(geocoder.search('aa')).rejects.toBeInstanceOf(GeocoderUnavailable);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  const station = { ...result, osm_id: 2, display_name: 'вокзал', addresstype: 'railway', category: 'railway', type: 'station' };
  const sector = { ...result, osm_id: 3, display_name: 'Сектор Ботаника', addresstype: 'suburb',
    geojson: { type: 'Polygon', coordinates: [[[28.8, 47], [28.9, 47], [28.9, 47.1], [28.8, 47]]] } };
  const answering = (answers: Record<string, unknown[]>) =>
    vi.fn(async (url: URL) => json(answers[url.searchParams.get('q')! + (url.searchParams.get('bounded') ? ' в рамке' : '')] ?? []));
  const over = (fetchImpl: ReturnType<typeof answering>) =>
    createNominatim({ url: 'https://n.test', userAgent: 'x', repo: repo(), fetchImpl: fetchImpl as typeof fetch, intervalMs: 0 });

  it('район вместо вокзала: ищет внутри названного города двумя запросами', async () => {
    const fetchImpl = answering({ 'Ботаника, Кишинёв': [station], Кишинёв: [result], 'Ботаника в рамке': [sector] });
    const areas = await over(fetchImpl).search('Ботаника, Кишинёв');
    expect(areas.map((a) => [a.name, !!a.transport])).toEqual([['Сектор Ботаника', false], ['вокзал', true]]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls[2][0].searchParams.get('viewbox')).toBe('28.7,46.9,29,47.1');
  });
  // Так отвечает настоящий сервер на оба порядка: вокзал, названный как город.
  const named = { ...station, display_name: 'Кишинёв, улица Вокзальная аллея, Кишинэу, Сектор Чентру, муниципий Кишинэу, MD-2000, Молдова' };
  const city = { ...result, display_name: 'Кишинэу, муниципий Кишинэу, Молдова' };
  it.each([
    ['Ботаника, Кишинёв', 'Кишинёв'],
    ['Кишинёв, Ботаника', 'Кишинёв'],
    ['Кишинёв, Ботаника, Молдова', 'Кишинёв, Молдова'],
    ['Ботаника, Кишинёв, Молдова', 'Кишинёв, Молдова'],
  ])('порядок слов не важен: %s', async (query, cityQuery) => {
    const fetchImpl = answering({ [query]: [named], [cityQuery]: [city], 'Ботаника в рамке': [sector] });
    const areas = await over(fetchImpl).search(query);
    expect(areas[0].name).toBe('Сектор Ботаника');
    expect(fetchImpl.mock.calls.map((c) => c[0].searchParams.get('q'))).toEqual([query, cityQuery, 'Ботаника']);
  });
  it('латиница без диакритики тоже узнаёт город', async () => {
    const found = { ...named, display_name: 'Chișinău, Aleea Gării, Chișinău, Centru Sector, Chișinău Municipality, Moldova' };
    const fetchImpl = answering({ 'Chisinau, Botanica': [found], Chisinau: [city], 'Botanica в рамке': [sector] });
    await over(fetchImpl).search('Chisinau, Botanica', 'en');
    expect(fetchImpl.mock.calls.map((c) => c[0].searchParams.get('q'))).toEqual(['Chisinau, Botanica', 'Chisinau', 'Botanica']);
  });
  it('«St.» в начале названия города не считается улицей', async () => {
    const fetchImpl = answering({ 'Nevsky, St. Petersburg': [] });
    await over(fetchImpl).search('Nevsky, St. Petersburg');
    expect(fetchImpl.mock.calls.map((c) => c[0].searchParams.get('q'))).toContain('St. Petersburg');
  });
  it('город со страной и адрес с городом впереди лишних запросов не дают', async () => {
    for (const query of ['Кишинёв, Молдова', 'Кишинёв, ул. Пушкина 22', 'Кишинёв, ул. Пушкина, Молдова']) {
      const fetchImpl = answering({ [query]: [named] });
      await over(fetchImpl).search(query);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });
  it('запасных запросов нет, когда район найден или это адрес', async () => {
    for (const [query, answer] of [['Медеуский район, Алматы', sector], ['Armeneasca 5, Chisinau', station], ['str. Columna, Chisinau', station]] as const) {
      const fetchImpl = answering({ [query]: [answer] });
      await over(fetchImpl).search(query);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });
  it('у точки-района остаётся её рамка', () => {
    const area = toArea({ ...result, addresstype: 'quarter', boundingbox: ['47.0', '47.004', '28.8', '28.804'] });
    expect(area.bbox).toEqual([28.8, 47.0, 28.804, 47.004]);
  });
  it('дом расширяется до окрестности', () => {
    const area = toArea({ ...result, boundingbox: ['47.0', '47.0001', '28.8', '28.8001'] });
    expect(area.geometry).toBeNull();
    expect(bboxAreaKm2(area.bbox)).toBeCloseTo(0.64, 1);
  });
});

describe('Overture', () => {
  it('берёт выпуски из списка', () => {
    const xml = '<CommonPrefixes><Prefix>release/2026-12-16.0/</Prefix></CommonPrefixes><Prefix>release/2026-11-18.0/</Prefix><Prefix>release/</Prefix>';
    expect(parseReleases(xml).at(-1)).toBe('2026-12-16.0');
  });
  it('не подставляет в запрос ничего, кроме чисел и номера выпуска', () => {
    expect(() => overtureSql([1, 2, 3, 4], "x'; DROP", 0.6)).toThrow();
    expect(() => overtureSql([Number.NaN, 2, 3, 4], '2026-12-16.0', 0.6)).toThrow();
    expect(overtureSql([1, 2, 3, 4], '2026-12-16.0', 0.6)).toContain('confidence >= 0.6');
  });
  it('разбирает строку с источниками полей', () => {
    const p = rowToPlace({
      id: 'x', name: 'Aurora', common_names: null, confidence: 0.8, websites: null, socials: null, emails: null, phones: ['+1'],
      brand: null, addresses: [{ freeform: 'Str. 1', postcode: '<<not-applicable>>' }], operating_status: null,
      basic_category: null, category: 'spa', category_group: 'lifestyle_services', lon: 1, lat: 2,
      sources: [{ property: '', dataset: 'meta' }, { property: '/properties/phones', dataset: 'Foursquare' }],
    });
    expect(p).toMatchObject({ phones: [{ value: '+1', source: 'Overture (Foursquare)' }], address: { street: 'Str. 1', postcode: null } });
  });
});

describe('OSM', () => {
  it('разбирает элемент', () => {
    const p = elementToPlace({ type: 'way', id: 5, center: { lat: 1, lon: 2 }, tags: { name: 'Зуб', 'name:ro': 'Dinte', amenity: 'dentist', 'contact:instagram': '@zub', phone: '1;2' } });
    expect(p).toMatchObject({ id: 'osm:w5', category: 'dental_clinic', altNames: ['Dinte'], sources: ['OSM'] });
    expect(p!.socials[0].value).toBe('https://instagram.com/zub');
    expect(p!.phones).toHaveLength(2);
  });
  it('запрос просит только теги и центр, порядок координат юг-запад-север-восток', () => {
    expect(overpassQuery(['["shop"]'], [1, 2, 3, 4])).toContain('nwr["shop"]["name"](2.00000,1.00000,4.00000,3.00000);');
  });

  const bbox = [28.8, 47, 28.82, 47.02] as [number, number, number, number];
  const element = { type: 'node', id: 1, lat: 47, lon: 28.8, tags: { name: 'A', shop: 'bakery' } };
  const source = (fetchImpl: typeof fetch, r = repo()) =>
    createOsmSource({ url: 'https://o.test', userAgent: 'x', repo: r, fetchImpl, intervalMs: 0, retryMs: 1 });

  it('POST, по одному запросу одновременно, повторный вызов из кэша', async () => {
    let active = 0;
    let max = 0;
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(init?.method).toBe('POST');
      max = Math.max(max, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return json({ elements: [element] });
    });
    const osm = source(fetchImpl as typeof fetch);
    const signal = new AbortController().signal;
    expect(await osm(bbox, signal)).toMatchObject({ failed: 0, total: 4 });
    await osm(bbox, signal);
    expect([fetchImpl.mock.calls.length, max]).toEqual([4, 1]);
  });
  it('занятый сервер: повтор, остановка после двух отказов подряд и память об отказе', async () => {
    const fetchImpl = vi.fn(async () => json({}, 504));
    const osm = source(fetchImpl as unknown as typeof fetch);
    const signal = new AbortController().signal;
    expect(await osm(bbox, signal)).toMatchObject({ failed: 4, total: 4, reason: 'busy', places: [] });
    // Два участка по две попытки, дальше сервер не беспокоим.
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    await osm(bbox, signal);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    await osm(bbox, signal, true);
    expect(fetchImpl).toHaveBeenCalledTimes(8);
  });
  it('ответ 200 с remark об ошибке не кэшируется как полный', async () => {
    const fetchImpl = vi.fn(async () => json({ elements: [], remark: 'runtime error: Query timed out' }));
    const osm = source(fetchImpl as unknown as typeof fetch);
    expect((await osm(bbox, new AbortController().signal)).failed).toBe(4);
  });
});
