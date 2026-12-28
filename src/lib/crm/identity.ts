// По каким признакам узнать тот же бизнес, даже если источник выдал ему другой идентификатор.
import { isDescriptive, normalizedName, phoneKey } from '../leads/names.ts';
import type { Place } from '../types.ts';

// Ячейки около 220 м (рядом) и 2 км (тот же район).
const FINE = [0.002, 0.003] as const;
const COARSE = [0.02, 0.03] as const;

function cells(place: Place, [dLat, dLon]: readonly [number, number], around: boolean): string[] {
  const y = Math.floor(place.lat / dLat);
  const x = Math.floor(place.lon / dLon);
  if (!around) return [`${y}:${x}`];
  return [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => `${y + dy}:${x + dx}`));
}

/**
 * Ключи бизнеса. around: добавить соседние ячейки. Так делает сторона, которая запоминает,
 * поэтому проверяемому бизнесу хватает своей ячейки.
 */
export function identityKeys(place: Place, around: boolean): string[] {
  const keys = new Set<string>();
  for (const id of [place.id, ...place.aliases, place.osmId]) if (id) keys.add(`id:${id}`);
  const names = [...new Set([place.name, ...place.altNames].map(normalizedName))].filter((n) => n.length > 2);
  const phones = place.phones.map((p) => phoneKey(p.value)).filter((p) => p !== null);
  const emails = place.emails.map((e) => e.value.trim().toLowerCase());
  const fine = cells(place, FINE, around);
  const coarse = cells(place, COARSE, around);
  for (const cell of fine) {
    for (const phone of phones) keys.add(`p:${phone}|${cell}`);
    // Общее название вроде «Аптека» само по себе бизнес не определяет.
    for (const name of names) if (!isDescriptive(name)) keys.add(`n:${name}|${cell}`);
  }
  for (const cell of coarse) {
    for (const name of names) {
      for (const phone of phones) keys.add(`np:${name}|${phone}|${cell}`);
      for (const email of emails) keys.add(`ne:${name}|${email}|${cell}`);
    }
  }
  return [...keys];
}

/** Поиск «своего» среди запомненных. */
export function identityIndex<T>(items: T[], placeOf: (item: T) => Place): (place: Place) => T | undefined {
  const map = new Map<string, T>();
  for (const item of items) for (const key of identityKeys(placeOf(item), true)) if (!map.has(key)) map.set(key, item);
  return (place) => {
    // Свой идентификатор важнее похожести.
    for (const key of identityKeys(place, false)) {
      const found = map.get(key);
      if (found) return found;
    }
  };
}
