// Геокодер Nominatim. Правила https://operations.osmfoundation.org/policies/nominatim/ соблюдаются здесь:
// не чаще 1 запроса в секунду на всё приложение, кэш, свой User-Agent, только по явной команде пользователя.
import type { Repo } from '../db/repo.ts';
import { bboxAreaKm2, bboxAround } from '../geo.ts';
import { createQueue } from '../throttle.ts';
import type { Area, BBox, PolygonGeometry } from '../types.ts';

export const NOMINATIM_INTERVAL_MS = 1100;
const CACHE_MS = 30 * 86_400_000;
/** Меньшие объекты (дом, киоск) расширяются до квартала вокруг. */
const SMALL_KM2 = 0.3;
const AROUND_METERS = 400;

export interface Geocoder {
  search(query: string): Promise<Area[]>;
}

export interface NominatimResult {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  display_name: string;
  addresstype?: string;
  type?: string;
  boundingbox: [string, string, string, string];
  geojson?: { type: string; coordinates: unknown };
}

export function toArea(r: NominatimResult): Area {
  const [s, n, w, e] = r.boundingbox.map(Number);
  let bbox: BBox = [w, s, e, n];
  let geometry: PolygonGeometry | null =
    r.geojson && (r.geojson.type === 'Polygon' || r.geojson.type === 'MultiPolygon') ? (r.geojson as PolygonGeometry) : null;
  if (bboxAreaKm2(bbox) < SMALL_KM2) {
    bbox = bboxAround(Number(r.lat), Number(r.lon), AROUND_METERS);
    geometry = null;
  }
  return { id: `${r.osm_type}/${r.osm_id}`, name: r.display_name, kind: r.addresstype ?? r.type ?? '', bbox, geometry };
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

  return {
    async search(query) {
      const text = query.trim().replace(/\s+/g, ' ');
      const key = `geocode:${options.url}:ru:${text.toLowerCase()}`;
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
            'accept-language': 'ru',
          }).toString();
          let results: NominatimResult[];
          try {
            const response = await fetchImpl(url, {
              headers: { 'User-Agent': options.userAgent, 'Accept-Language': 'ru' },
              signal: AbortSignal.timeout(20_000),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            results = (await response.json()) as NominatimResult[];
          } catch (error) {
            throw new GeocoderUnavailable(String(error));
          }
          // Одинаковые по названию варианты неразличимы в списке выбора: оставляем первый.
          const areas = [...new Map(results.map(toArea).reverse().map((area) => [area.name, area])).values()].reverse();
          options.repo.saveAreas(areas);
          options.repo.setCache(key, areas);
          return areas;
        })
      );
    },
  };
}
