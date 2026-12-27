// OpenStreetMap через Overpass (overpass.private.coffee). Ограничения: небольшие участки, по одному запросу,
// узкие категории, кэш, POST, честный User-Agent. Сбой здесь не должен ломать поиск.
import type { Repo } from '../db/repo.ts';
import { splitBBox } from '../geo.ts';
import { createQueue, sleep } from '../throttle.ts';
import type { BBox, Contact, Place } from '../types.ts';
import type { OsmResult, OsmSource } from './types.ts';

export const OSM_TILE_KM2 = 160;
export const OSM_INTERVAL_MS = 1500;
const CACHE_MS = 30 * 86_400_000;
const RETRY_MS = 6000;
/** Сколько помним отказ: повторный поиск не тратит время и не тревожит занятый сервер. */
export const FAILURE_MS = 3600_000;
/** Общий предел на сверку: дольше ждать незачем. */
const BUDGET_MS = 120_000;

export const OSM_GROUPS = [
  ['["shop"]'],
  ['["amenity"~"^(restaurant|cafe|bar|pub|fast_food|pharmacy|dentist|clinic|doctors|veterinary|car_wash|car_rental|fuel|bank|nightclub|driving_school|kindergarten)$"]'],
  ['["office"]', '["craft"]'],
  ['["tourism"~"^(hotel|hostel|guest_house|motel|apartment|museum|gallery)$"]', '["healthcare"]', '["leisure"~"^(fitness_centre|sports_centre|dance|escape_game|bowling_alley)$"]'],
];

export function overpassQuery(filters: string[], [w, s, e, n]: BBox): string {
  const box = [s, w, n, e].map((v) => v.toFixed(5)).join(',');
  return `[out:json][timeout:30][maxsize:67108864];(${filters.map((f) => `nwr${f}["name"](${box});`).join('')});out tags center qt;`;
}

// Значение тега OSM -> [категория в словаре Overture, группа].
const TAGS: Record<string, [string, string]> = {
  hairdresser: ['hair_salon', 'lifestyle_services'], beauty: ['beauty_salon', 'lifestyle_services'],
  massage: ['massage_therapy', 'lifestyle_services'], tattoo: ['tattoo_and_piercing', 'lifestyle_services'],
  dentist: ['dental_clinic', 'health_care'], clinic: ['outpatient_care_facility', 'health_care'],
  doctors: ['doctors_office', 'health_care'], pharmacy: ['pharmacy', 'health_care'],
  veterinary: ['veterinarian', 'health_care'], car_repair: ['automotive_repair', 'travel_and_transportation'],
  car_parts: ['auto_parts_store', 'shopping'], tyres: ['tire_dealer_and_repair', 'travel_and_transportation'],
  car: ['auto_dealer', 'travel_and_transportation'], car_wash: ['car_wash', 'travel_and_transportation'],
  car_rental: ['car_rental_service', 'travel_and_transportation'], fuel: ['gas_station', 'travel_and_transportation'],
  travel_agency: ['travel_agent', 'travel_and_transportation'], hotel: ['hotel', 'lodging'], hostel: ['hostel', 'lodging'],
  guest_house: ['private_lodging', 'lodging'], motel: ['hotel', 'lodging'], apartment: ['holiday_rental_home', 'lodging'],
  restaurant: ['restaurant', 'food_and_drink'], cafe: ['cafe', 'food_and_drink'], bar: ['bar', 'food_and_drink'],
  pub: ['pub', 'food_and_drink'], fast_food: ['fast_food_restaurant', 'food_and_drink'],
  nightclub: ['dance_club', 'arts_and_entertainment'], bakery: ['bakery', 'food_and_drink'],
  supermarket: ['grocery_store', 'shopping'], convenience: ['convenience_store', 'shopping'],
  clothes: ['clothing_store', 'shopping'], shoes: ['shoe_store', 'shopping'], furniture: ['furniture_store', 'shopping'],
  florist: ['flowers_and_gifts_store', 'shopping'], jewelry: ['jewelry_store', 'shopping'],
  electronics: ['electronics_store', 'shopping'], mobile_phone: ['mobile_phone_store', 'shopping'],
  optician: ['eyewear_store', 'shopping'], pet: ['pet_store', 'shopping'], books: ['bookstore', 'shopping'],
  hardware: ['hardware_store', 'shopping'], doityourself: ['home_improvement_store', 'shopping'],
  butcher: ['butcher_shop', 'shopping'], alcohol: ['liquor_store', 'shopping'], cosmetics: ['cosmetics_and_fragrance_store', 'shopping'],
  fitness_centre: ['gym', 'sports_and_recreation'], sports_centre: ['sport_or_fitness_facility', 'sports_and_recreation'],
  dance: ['dance_studio', 'sports_and_recreation'], lawyer: ['attorney_or_law_firm', 'services_and_business'],
  estate_agent: ['real_estate_agent', 'services_and_business'], insurance: ['insurance_agency', 'services_and_business'],
  bank: ['bank', 'services_and_business'], government: ['government_office', 'community_and_government'],
  driving_school: ['driving_school', 'education'], kindergarten: ['preschool', 'education'],
  dry_cleaning: ['dry_cleaning', 'lifestyle_services'], laundry: ['laundromat', 'lifestyle_services'],
  museum: ['museum', 'arts_and_entertainment'], gallery: ['art_gallery', 'arts_and_entertainment'],
};

const KEYS = ['shop', 'amenity', 'craft', 'healthcare', 'tourism', 'leisure', 'office'] as const;
const KEY_GROUP: Record<(typeof KEYS)[number], string> = {
  shop: 'shopping', amenity: 'services_and_business', craft: 'services_and_business', healthcare: 'health_care',
  tourism: 'lodging', leisure: 'sports_and_recreation', office: 'services_and_business',
};

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function elementToPlace(element: OsmElement): Place | null {
  const tags = element.tags ?? {};
  const position = element.center ?? element;
  const key = KEYS.find((k) => tags[k] && tags[k] !== 'no' && tags[k] !== 'vacant');
  if (!tags.name || !key || position.lat === undefined || position.lon === undefined) return null;
  const values = (...names: string[]): Contact[] => [
    ...new Map(
      names
        .flatMap((n) => tags[n]?.split(';') ?? [])
        .map((v) => v.trim())
        .filter(Boolean)
        .map((value) => [value, { value, source: 'OpenStreetMap' }]),
    ).values(),
  ];
  const social = (network: string) =>
    values(`contact:${network}`).map((c) => (/[./]/.test(c.value) && /\.(com|me|ru)\//.test(c.value) ? c : { ...c, value: `https://${network}.com/${c.value.replace(/^@/, '')}` }));
  const [category, group] = TAGS[tags[key]] ?? [tags[key] === 'yes' ? key : tags[key], KEY_GROUP[key]];
  const id = `osm:${element.type[0]}${element.id}`;
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ') || null;
  return {
    id,
    aliases: [],
    name: tags.name,
    altNames: [...new Set([tags['name:ru'], tags['name:ro'], tags['name:en'], tags.int_name].filter((n): n is string => !!n && n !== tags.name))],
    lat: position.lat,
    lon: position.lon,
    category,
    basicCategory: null,
    categoryGroup: group,
    address: {
      street,
      locality: tags['addr:city'] ?? null,
      region: null,
      postcode: tags['addr:postcode'] ?? null,
      country: tags['addr:country'] ?? null,
    },
    phones: values('phone', 'contact:phone', 'contact:mobile', 'mobile'),
    emails: values('email', 'contact:email'),
    websites: values('website', 'contact:website', 'url'),
    socials: [...social('facebook'), ...social('instagram'), ...values('contact:vk', 'contact:telegram', 'contact:ok')],
    brand: tags.brand ?? null,
    confidence: null,
    operatingStatus: null,
    sources: ['OSM'],
    osmId: id,
  };
}

class OverpassError extends Error {
  readonly reason: 'busy' | 'down';
  constructor(reason: 'busy' | 'down', message: string) {
    super(message);
    this.reason = reason;
  }
}

export function createOsmSource(options: {
  url: string;
  userAgent: string;
  repo: Repo;
  fetchImpl?: typeof fetch;
  intervalMs?: number;
  retryMs?: number;
  budgetMs?: number;
}): OsmSource {
  const queue = createQueue(options.intervalMs ?? OSM_INTERVAL_MS);
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request(query: string, signal: AbortSignal): Promise<OsmElement[]> {
    let response: Response;
    try {
      response = await fetchImpl(options.url, {
        method: 'POST',
        headers: { 'User-Agent': options.userAgent, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: query }).toString(),
        signal: AbortSignal.any([signal, AbortSignal.timeout(40_000)]),
      });
    } catch (error) {
      signal.throwIfAborted();
      throw new OverpassError('down', String(error));
    }
    if (response.status === 429 || response.status === 504) throw new OverpassError('busy', `HTTP ${response.status}`);
    if (!response.ok) throw new OverpassError('down', `HTTP ${response.status}`);
    const body = (await response.json().catch(() => null)) as { elements?: OsmElement[]; remark?: string } | null;
    // Превышение времени или памяти сервер сообщает в remark при коде 200: ответ неполный.
    if (!body?.elements || /error/i.test(body.remark ?? '')) throw new OverpassError('busy', body?.remark ?? 'bad response');
    return body.elements;
  }

  async function load(query: string, signal: AbortSignal): Promise<OsmElement[]> {
    const key = `osm:${query}`;
    const cached = options.repo.getCache<OsmElement[]>(key, CACHE_MS);
    if (cached) return cached.data;
    const once = () => queue(() => request(query, signal), signal);
    let elements: OsmElement[];
    try {
      elements = await once();
    } catch (error) {
      if (!(error instanceof OverpassError) || error.reason !== 'busy') throw error;
      await sleep(options.retryMs ?? RETRY_MS, signal);
      elements = await once();
    }
    options.repo.setCache(key, elements);
    return elements;
  }

  return async (bbox, signal, retryFailed = false): Promise<OsmResult> => {
    const queries = splitBBox(bbox, OSM_TILE_KM2).flatMap((tile) => OSM_GROUPS.map((group) => overpassQuery(group, tile)));
    const budget = AbortSignal.any([signal, AbortSignal.timeout(options.budgetMs ?? BUDGET_MS)]);
    const places = new Map<string, Place>();
    let failed = 0;
    let inRow = 0;
    let reason: OsmResult['reason'] = null;
    for (const query of queries) {
      try {
        const cached = options.repo.getCache(`osm:${query}`, CACHE_MS);
        const refused = retryFailed || cached ? null : options.repo.getCache<OsmResult['reason']>(`osm-failed:${query}`, FAILURE_MS);
        if (refused) {
          failed++;
          reason = refused.data;
          continue;
        }
        // Два отказа подряд: сервер не беспокоим, берём только то, что уже в кэше.
        if (!cached && inRow >= 2) {
          failed++;
          options.repo.setCache(`osm-failed:${query}`, reason);
          continue;
        }
        for (const element of await load(query, budget)) {
          const place = elementToPlace(element);
          if (place) places.set(place.id, place);
        }
        inRow = 0;
      } catch (error) {
        signal.throwIfAborted();
        failed++;
        inRow++;
        reason = error instanceof OverpassError ? error.reason : 'busy';
        options.repo.setCache(`osm-failed:${query}`, reason);
      }
    }
    return { places: [...places.values()], failed, total: queries.length, reason };
  };
}
