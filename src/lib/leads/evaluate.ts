// Из мест, проверок и отметок делает список для интерфейса.
import type { Lead, Mark, Place, WebsiteCheck } from '../types.ts';
import { classify, siteTargets } from '../website/classify.ts';
import { hostOf } from '../website/urls.ts';
import { candidate, categoryFamily } from './match.ts';
import { coreWords, isDescriptive, normalizedName } from './names.ts';
import { scoreLead } from './score.ts';
import { CHAIN_SIZE } from './weights.ts';

export interface History {
  checks: Map<string, WebsiteCheck[]>;
  marks: Map<string, Mark>;
}

export const EMPTY_HISTORY: History = { checks: new Map(), marks: new Map() };

/** Отмечает сеть: `h:host` у общего своего сайта, `i:id` у точек сети с одним названием. */
export function findChains(places: Place[]): Set<string> {
  const chains = new Set<string>();
  const hosts = new Map<string, number>();
  const names = new Map<string, Place[]>();
  for (const place of places) {
    for (const host of new Set(siteTargets(place).own.map(hostOf))) hosts.set(host, (hosts.get(host) ?? 0) + 1);
    const name = normalizedName(place.name);
    const same = names.get(name);
    if (same) same.push(place);
    else names.set(name, [place]);
  }
  for (const [host, n] of hosts) if (n >= CHAIN_SIZE) chains.add(`h:${host}`);
  for (const [name, same] of names) {
    if (same.length < CHAIN_SIZE || name.length <= 2) continue;
    if (isNamedChain(name, same)) for (const place of same) chains.add(`i:${place.id}`);
  }
  return chains;
}

/**
 * Одинакового названия мало: «Miradis» или «Levant» носят разные бизнесы. Нужен второй признак: бренд,
 * общий телефон или страница, либо одна категория при названии, которое случайно не повторяют.
 */
function isNamedChain(name: string, same: Place[]): boolean {
  if (same.some((p) => p.brand)) return true;
  if (isDescriptive(name)) return false;
  const seen = new Map<string, number>();
  const keys = same.map((p) => {
    const c = candidate(p);
    const own = [...new Set([...c.phones, ...c.links])];
    for (const key of own) seen.set(key, (seen.get(key) ?? 0) + 1);
    return own;
  });
  if (keys.filter((own) => own.some((k) => seen.get(k)! > 1)).length >= CHAIN_SIZE) return true;
  const families = new Set(same.map((p) => categoryFamily(p.category) ?? p.category));
  return families.size === 1 && coreWords(name.split(' '), new Set()).length >= 2;
}

/** Ключи, по которым видно, что эта точка из сети. */
const chainKeys = (place: Place) => [`i:${place.id}`, ...siteTargets(place).own.map((url) => `h:${hostOf(url)}`)];

/** knownChain: сеть уже определена раньше по всей выдаче (пересчёт одного бизнеса). */
export function evaluate(place: Place, history: History, chains: Set<string>, knownChain = false): Lead {
  const ids = [place.id, ...place.aliases];
  const checks = ids.flatMap((id) => history.checks.get(id) ?? []);
  const mark = ids.map((id) => history.marks.get(id)).find(Boolean) ?? null;
  const { status, evidence } = classify(place, checks, mark);
  const isChain = knownChain || !!place.brand || chainKeys(place).some((k) => chains.has(k));
  const { score, reasons, hidden } = scoreLead({ place, status, isChain, mark: mark?.mark ?? null });
  const checkedAt = checks.reduce<string | null>((last, c) => (!last || c.at > last ? c.at : last), null);
  return { ...place, status, evidence, score, reasons, hidden, mark, checkedAt };
}

export function evaluateAll(places: Place[], history: History): Lead[] {
  const chains = findChains(places);
  return places
    .map((place) => evaluate(place, history, chains))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ru'));
}

/** Убирает выводы, оставляя только данные источников. */
export function strip(lead: Lead): Place {
  const { status, evidence, score, reasons, hidden, mark, checkedAt, ...place } = lead;
  void [status, evidence, score, reasons, hidden, mark, checkedAt];
  return place;
}
