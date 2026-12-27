// Из мест, проверок и отметок делает список для интерфейса.
import type { Lead, Mark, Place, WebsiteCheck } from '../types.ts';
import { classify, siteTargets } from '../website/classify.ts';
import { hostOf } from '../website/urls.ts';
import { normalizedName } from './names.ts';
import { scoreLead } from './score.ts';
import { CHAIN_SIZE } from './weights.ts';

export interface History {
  checks: Map<string, WebsiteCheck[]>;
  marks: Map<string, Mark>;
}

export const EMPTY_HISTORY: History = { checks: new Map(), marks: new Map() };

/** Ключи, по которым видно сеть: одинаковое название или свой сайт у нескольких точек. */
export function chainKeys(place: Place): string[] {
  const keys = [`n:${normalizedName(place.name)}`];
  for (const url of siteTargets(place).own) keys.push(`h:${hostOf(url)}`);
  return keys;
}

export function findChains(places: Place[]): Set<string> {
  const counts = new Map<string, number>();
  for (const place of places) {
    for (const key of new Set(chainKeys(place))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts].filter(([key, n]) => n >= CHAIN_SIZE && key.length > 4).map(([key]) => key));
}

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
