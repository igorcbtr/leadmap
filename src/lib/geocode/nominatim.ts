// Геокодер Nominatim. Правила https://operations.osmfoundation.org/policies/nominatim/ соблюдаются здесь:
// не чаще 1 запроса в секунду на всё приложение, кэш, свой User-Agent, только по явной команде пользователя.
import type { Repo } from '../db/repo.ts';
import type { UiLang } from '../i18n/lang.ts';
import { bboxAreaKm2, bboxAround } from '../geo.ts';
import { createQueue } from '../throttle.ts';
import type { Area, BBox, PolygonGeometry } from '../types.ts';

export const NOMINATIM_INTERVAL_MS = 1100;
const CACHE_MS = 30 * 86_400_000;
/** Меньшие объекты (дом, киоск) расширяются до квартала вокруг. */
const SMALL_KM2 = 0.3;
const AROUND_METERS = 400;

const DISTRICT = new Set(['suburb', 'borough', 'city_district', 'district', 'quarter', 'neighbourhood', 'county', 'state_district']);
const SETTLEMENT = new Set(['city', 'town', 'village', 'hamlet', 'municipality']);
const TRANSPORT = new Set(['station', 'halt', 'stop', 'platform', 'bus_stop', 'bus_station', 'tram_stop', 'aerodrome', 'terminal']);
/** «St. Petersburg», «St Louis»: в начале это «святой», а не «street». */
const SAINT = /^st\.?\s+/iu;
/** Страна в конце запроса не город и не район. */
const COUNTRY = /^((республика|republic of|republica) )?(молдова|молдавия|moldova|россия|russia|украина|ukraine|румыния|romania|românia|казахстан|kazakhstan|беларусь|белоруссия|belarus|грузия|georgia|армения|armenia|азербайджан|azerbaijan|узбекистан|uzbekistan|кыргызстан|киргизия|kyrgyzstan|таджикистан|tajikistan)$/iu;
/** По этим словам первая часть запроса похожа на адрес, а не на район. */
const STREET = /\d|(^|\s)(улица|ул|проспект|пр|бульвар|переулок|шоссе|площадь|strada|str|bd|bulevardul|soseaua|calea|street|st|avenue|ave|road|rd)(\.|\s|$)/iu;

export interface Geocoder {
  search(query: string, lang?: UiLang): Promise<Area[]>;
}

export interface NominatimResult {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  display_name: string;
  addresstype?: string;
  category?: string;
  type?: string;
  boundingbox: [string, string, string, string];
  geojson?: { type: string; coordinates: unknown };
}

export function toArea(r: NominatimResult): Area {
  const [s, n, w, e] = r.boundingbox.map(Number);
  let bbox: BBox = [w, s, e, n];
  let geometry: PolygonGeometry | null =
    r.geojson && (r.geojson.type === 'Polygon' || r.geojson.type === 'MultiPolygon') ? (r.geojson as PolygonGeometry) : null;
  const kind = r.addresstype ?? r.type ?? '';
  // У точки-района без границы своя рамка: она и есть размер района.
  if (!DISTRICT.has(kind) && bboxAreaKm2(bbox) < SMALL_KM2) {
    bbox = bboxAround(Number(r.lat), Number(r.lon), AROUND_METERS);
    geometry = null;
  }
  const transport = ['railway', 'aeroway', 'public_transport'].includes(r.category ?? '') || TRANSPORT.has(r.type ?? '');
  return { id: `${r.osm_type}/${r.osm_id}`, name: r.display_name, kind, bbox, geometry, ...(transport && { transport }) };
}

const isPlace = (area: Area) => !area.transport && (DISTRICT.has(area.kind) || SETTLEMENT.has(area.kind));
/** Районы и населённые пункты выше, остановки и вокзалы ниже всего остального. */
const rank = (area: Area) => (isPlace(area) ? 0 : area.transport ? 2 : 1);

/** Начала значимых слов без диакритики: «Кишинёв», «Кишинэу» и «Chișinău», «Chisinau» сходятся. */
const stems = (text: string) =>
  (text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/\p{L}{4,}/gu) ?? [])
    .filter((w) => !/^(раио|сект|sect|муни|muni|горо|окру)/.test(w))
    .map((w) => w.slice(0, 4));

/**
 * Насколько высоко в адресах найденного стоит это название: 0 у страны, чем больше, тем мельче.
 * Часть адреса должна целиком состоять из слов запроса («муниципий Кишинэу», но не «Центральный округ»).
 */
function level(found: Area[], part: string): number {
  const wanted = stems(part);
  return Math.min(
    Infinity,
    ...found.map((area) => {
      const i = area.name.split(',').reverse().findIndex((piece) => {
        const words = stems(piece);
        return words.length > 0 && words.every((word) => wanted.includes(word));
      });
      return i < 0 ? Infinity : i;
    }),
  );
}

/**
 * Найден ли сам район: район с границей или населённый пункт с этим названием. Точки-кварталы
 * («Новые Чеканы») и город вместо его сектора («Буюканы, Кишинёв») этого не дают.
 */
function answers(area: Area, district: string): boolean {
  if (area.transport) return false;
  if (DISTRICT.has(area.kind)) return !!area.geometry;
  const head = stems(area.name.split(',')[0]);
  return SETTLEMENT.has(area.kind) && stems(district).some((s) => head.includes(s));
}

export class GeocoderUnavailable extends Error {
  override name = 'GeocoderUnavailable';
}

/** По имени, а не instanceof: в сборке Next служба и маршрут могут получить разные копии класса. */
export const isGeocoderUnavailable = (error: unknown): boolean => error instanceof Error && error.name === 'GeocoderUnavailable';

export function createNominatim(options: {
  url: string;
  userAgent: string;
  repo: Repo;
  fetchImpl?: typeof fetch;
  intervalMs?: number;
}): Geocoder {
  const queue = createQueue(options.intervalMs ?? NOMINATIM_INTERVAL_MS);
  const fetchImpl = options.fetchImpl ?? fetch;

  /** Один запрос к серверу через общую очередь и кэш. viewbox: искать только внутри рамки. */
  async function request(text: string, lang: UiLang, viewbox?: BBox): Promise<Area[]> {
    const key = `geocode2:${options.url}:${lang}:${text.toLowerCase()}${viewbox ? `:${viewbox.join(',')}` : ''}`;
    const load = () => options.repo.getCache<Area[]>(key, CACHE_MS)?.data;
    return (
      load() ??
      queue(async () => {
        // Пока запрос стоял в очереди, такой же мог уже выполниться.
        const cached = load();
        if (cached) return cached;
        const url = new URL(`${options.url}/search`);
        url.search = new URLSearchParams({
          q: text,
          format: 'jsonv2',
          limit: '6',
          polygon_geojson: '1',
          polygon_threshold: '0.001',
          'accept-language': lang,
          ...(viewbox && { viewbox: viewbox.join(','), bounded: '1' }),
        }).toString();
        let results: NominatimResult[];
        try {
          const response = await fetchImpl(url, {
            headers: { 'User-Agent': options.userAgent, 'Accept-Language': lang },
            signal: AbortSignal.timeout(20_000),
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          results = (await response.json()) as NominatimResult[];
        } catch (error) {
          throw new GeocoderUnavailable(String(error));
        }
        // Одинаковые по названию варианты неразличимы в списке выбора: оставляем первый.
        const areas = [...new Map(results.map(toArea).reverse().map((area) => [area.name, area])).values()].reverse();
        options.repo.setCache(key, areas);
        return areas;
      })
    );
  }

  /**
   * «Ботаника, Кишинёв» и «Кишинёв, Ботаника» Nominatim понимает как вокзал: в OSM район называется
   * «сектор Ботаника». Тогда находим город и ищем район внутри него. Это не больше двух запросов сверху.
   * Где город, а где район, видно по адресам уже найденного: город стоит в них выше.
   */
  async function districtInCity(text: string, lang: UiLang, found: Area[]): Promise<Area[]> {
    const parts = text.split(',').map((part) => part.trim()).filter(Boolean);
    const country = parts.length > 1 && COUNTRY.test(parts.at(-1)!) ? parts.pop()! : null;
    if (parts.length < 2 || parts.some((part) => STREET.test(part.replace(SAINT, '')))) return [];
    let [district, ...rest] = parts;
    if (rest.length === 1 && level(found, district) < level(found, rest[0])) [district, rest] = [rest[0], [district]];
    if (found.some((a) => answers(a, district))) return [];
    const cityQuery = [...rest, ...(country ? [country] : [])].join(', ');
    const city = (await request(cityQuery, lang)).find((a) => SETTLEMENT.has(a.kind));
    if (!city) return [];
    return (await request(district, lang, city.bbox)).filter(isPlace);
  }

  return {
    async search(query, lang = 'ru') {
      const text = query.trim().replace(/\s+/g, ' ');
      const found = await request(text, lang);
      let extra: Area[] = [];
      try {
        extra = await districtInCity(text, lang, found);
      } catch (error) {
        if (!isGeocoderUnavailable(error)) throw error;
      }
      const areas = [...new Map([...extra, ...found].map((a) => [a.id, a])).values()].sort((a, b) => rank(a) - rank(b));
      options.repo.saveAreas(areas);
      return areas;
    },
  };
}
