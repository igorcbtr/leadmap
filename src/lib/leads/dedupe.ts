// Объединение дублей внутри источника и сопоставление OSM с Overture: расстояние и похожесть названий.
import { distanceMeters } from '../geo.ts';
import type { Contact, Place } from '../types.ts';
import { candidate, conflicts, corroboration, sameBusiness, type Candidate } from './match.ts';
import { coreWords, nameWords, phoneKey } from './names.ts';

export const DUPLICATE_METERS = 80;
export const MATCH_METERS = 150;
export const PHONE_MATCH_METERS = 300;
/** В этом радиусе от торгового центра его название считается словом о месте. */
const MALL_METERS = 150;

const CELL = 0.004; // около 440 м по широте

/** Группа склеенных записей. Сравнение идёт с главной, а запреты проверяются со всеми: цепочки не растут. */
interface Group {
  place: Place;
  main: Candidate;
  members: Candidate[];
}

class Grid<T> {
  private cells = new Map<string, { lat: number; lon: number; item: T }[]>();

  add(lat: number, lon: number, item: T) {
    const key = `${Math.floor(lat / CELL)}:${Math.floor(lon / (CELL * 2))}`;
    const cell = this.cells.get(key);
    if (cell) cell.push({ lat, lon, item });
    else this.cells.set(key, [{ lat, lon, item }]);
  }

  *near(lat: number, lon: number): Generator<{ item: T; meters: number }> {
    const y = Math.floor(lat / CELL);
    const x = Math.floor(lon / (CELL * 2));
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const e of this.cells.get(`${y + dy}:${x + dx}`) ?? []) yield { item: e.item, meters: distanceMeters(lat, lon, e.lat, e.lon) };
      }
    }
  }
}

/** Названия торговых центров поблизости. */
function mallWords(places: Place[]): (place: Place) => Set<string> {
  const grid = new Grid<string[]>();
  for (const p of places) {
    if (p.category === 'shopping_mall') grid.add(p.lat, p.lon, coreWords(nameWords(p.name), new Set()));
  }
  return (place) => {
    const words = new Set<string>();
    for (const { item, meters } of grid.near(place.lat, place.lon)) if (meters <= MALL_METERS) item.forEach((w) => words.add(w));
    return words;
  };
}

/** Лучшая группа для записи или null. */
function findGroup(grid: Grid<Group>, item: Candidate, nameMeters: number, malls: Set<string>): Group | null {
  let best: Group | null = null;
  let bestScore = 0;
  for (const { item: group, meters } of grid.near(item.place.lat, item.place.lon)) {
    if (meters > PHONE_MATCH_METERS) continue;
    const near = meters <= nameMeters;
    // Названия сравниваются только там, где это может что-то решить: это самая дорогая часть.
    if (!near && !corroboration(group.main, item).samePhone) continue;
    const level = sameBusiness(group.main, item, near, malls);
    if (!level || group.members.some((m) => conflicts(m, item))) continue;
    const score = level - meters / 1000;
    if (score > bestScore) [best, bestScore] = [group, score];
  }
  return best;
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

function join(group: Group, item: Candidate) {
  group.place = mergePlaces(group.place, item.place);
  group.members.push(item);
}

function newGroup(grid: Grid<Group>, item: Candidate): Group {
  const group = { place: item.place, main: item, members: [item] };
  grid.add(item.place.lat, item.place.lon, group);
  return group;
}

/** Убирает дубли. Первой остаётся запись с большей уверенностью. */
export function dedupe(places: Place[]): Place[] {
  const ordered = [...places].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0) || a.id.localeCompare(b.id));
  const malls = mallWords(places);
  const grid = new Grid<Group>();
  const groups: Group[] = [];
  for (const place of ordered) {
    const item = candidate(place);
    const target = findGroup(grid, item, DUPLICATE_METERS, malls(place));
    if (target) join(target, item);
    else groups.push(newGroup(grid, item));
  }
  return groups.map((g) => g.place);
}

export interface MatchResult {
  places: Place[];
  matched: number;
  added: number;
}

/** Каждому объекту OSM ищет одну пару в основном списке. Без пары объект добавляется сам. */
export function matchOsm(base: Place[], osm: Place[]): MatchResult {
  const malls = mallWords([...base, ...osm]);
  const grid = new Grid<Group>();
  const groups = base.map((place) => newGroup(grid, candidate(place)));
  let matched = 0;
  const unmatched: Place[] = [];
  for (const place of dedupe(osm)) {
    const item = candidate(place);
    const target = findGroup(grid, item, MATCH_METERS, malls(place));
    if (target) {
      join(target, item);
      matched++;
    } else unmatched.push(place);
  }
  return { places: [...groups.map((g) => g.place), ...unmatched], matched, added: unmatched.length };
}
