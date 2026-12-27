// Объединение дублей внутри источника и сопоставление OSM с Overture: расстояние и похожесть названий.
import { distanceMeters } from '../geo.ts';
import type { Contact, Place } from '../types.ts';
import { nameTokens, phoneKey, tokenSimilarity } from './names.ts';

export const DUPLICATE_METERS = 80;
export const MATCH_METERS = 150;
export const PHONE_MATCH_METERS = 300;
export const NAME_THRESHOLD = 0.62;

const CELL = 0.004; // около 440 м по широте

interface Indexed {
  place: Place;
  tokens: string[][];
  phones: string[];
}

function index(place: Place): Indexed {
  return {
    place,
    tokens: [place.name, ...place.altNames].map(nameTokens),
    phones: place.phones.map((p) => phoneKey(p.value)).filter((p): p is string => !!p),
  };
}

class Grid {
  private cells = new Map<string, Indexed[]>();

  add(item: Indexed) {
    const key = `${Math.floor(item.place.lat / CELL)}:${Math.floor(item.place.lon / (CELL * 2))}`;
    const cell = this.cells.get(key);
    if (cell) cell.push(item);
    else this.cells.set(key, [item]);
  }

  *near(lat: number, lon: number): Generator<Indexed> {
    const y = Math.floor(lat / CELL);
    const x = Math.floor(lon / (CELL * 2));
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) yield* this.cells.get(`${y + dy}:${x + dx}`) ?? [];
  }
}

function similarity(a: Indexed, b: Indexed): number {
  let best = 0;
  for (const x of a.tokens) for (const y of b.tokens) best = Math.max(best, tokenSimilarity(x, y));
  return best;
}

/** Насколько b похоже на тот же бизнес, что и a. 0: разные. */
function sameness(a: Indexed, b: Indexed, nameMeters: number): number {
  const meters = distanceMeters(a.place.lat, a.place.lon, b.place.lat, b.place.lon);
  if (meters > PHONE_MATCH_METERS) return 0;
  const samePhone = a.phones.length > 0 && a.phones.some((p) => b.phones.includes(p));
  // Названия сравниваются только там, где это может что-то решить: это самая дорогая часть.
  if (!samePhone && meters > nameMeters) return 0;
  const name = similarity(a, b);
  if (samePhone && name >= 0.4) return 2 + name - meters / 1000;
  if (meters <= nameMeters && name >= NAME_THRESHOLD) return 1 + name - meters / 1000;
  return 0;
}

function mergeContacts(a: Contact[], b: Contact[], key: (v: string) => string): Contact[] {
  const seen = new Set(a.map((c) => key(c.value)));
  return [...a, ...b.filter((c) => !seen.has(key(c.value)) && seen.add(key(c.value)))];
}

const lower = (v: string) => v.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** Дополняет основную запись данными второй. Основная сохраняет идентификатор и положение. */
export function mergePlaces(main: Place, extra: Place): Place {
  const names = new Set([...main.altNames, extra.name, ...extra.altNames]);
  names.delete(main.name);
  return {
    ...main,
    aliases: [...new Set([...main.aliases, extra.id, ...extra.aliases])].filter((id) => id !== main.id),
    altNames: [...names],
    category: main.category ?? extra.category,
    basicCategory: main.basicCategory ?? extra.basicCategory,
    categoryGroup: main.categoryGroup ?? extra.categoryGroup,
    address: {
      street: main.address.street ?? extra.address.street,
      locality: main.address.locality ?? extra.address.locality,
      region: main.address.region ?? extra.address.region,
      postcode: main.address.postcode ?? extra.address.postcode,
      country: main.address.country ?? extra.address.country,
    },
    phones: mergeContacts(main.phones, extra.phones, (v) => phoneKey(v) ?? v),
    emails: mergeContacts(main.emails, extra.emails, lower),
    websites: mergeContacts(main.websites, extra.websites, lower),
    socials: mergeContacts(main.socials, extra.socials, lower),
    brand: main.brand ?? extra.brand,
    operatingStatus: main.operatingStatus ?? extra.operatingStatus,
    sources: [...new Set([...main.sources, ...extra.sources])],
    osmId: main.osmId ?? extra.osmId,
  };
}

/** Убирает дубли. Первой остаётся запись с большей уверенностью. */
export function dedupe(places: Place[]): Place[] {
  const ordered = [...places].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0) || a.id.localeCompare(b.id));
  const grid = new Grid();
  const kept: Indexed[] = [];
  for (const place of ordered) {
    const item = index(place);
    let target: Indexed | null = null;
    for (const other of grid.near(place.lat, place.lon)) {
      if (sameness(other, item, DUPLICATE_METERS) > 0) {
        target = other;
        break;
      }
    }
    if (target) target.place = mergePlaces(target.place, place);
    else {
      grid.add(item);
      kept.push(item);
    }
  }
  return kept.map((k) => k.place);
}

export interface MatchResult {
  places: Place[];
  matched: number;
  added: number;
}

/** Каждому объекту OSM ищет одну пару в основном списке. Без пары объект добавляется сам. */
export function matchOsm(base: Place[], osm: Place[]): MatchResult {
  const places = [...base];
  const grid = new Grid();
  const position = new Map<Indexed, number>();
  places.forEach((place, i) => {
    const item = index(place);
    position.set(item, i);
    grid.add(item);
  });
  let matched = 0;
  const unmatched: Place[] = [];
  for (const candidate of dedupe(osm)) {
    const item = index(candidate);
    let best: Indexed | null = null;
    let bestScore = 0;
    for (const other of grid.near(candidate.lat, candidate.lon)) {
      const score = sameness(other, item, MATCH_METERS);
      if (score > bestScore) [best, bestScore] = [other, score];
    }
    if (best) {
      const i = position.get(best)!;
      places[i] = mergePlaces(places[i], candidate);
      matched++;
    } else unmatched.push(candidate);
  }
  return { places: [...places, ...unmatched], matched, added: unmatched.length };
}
