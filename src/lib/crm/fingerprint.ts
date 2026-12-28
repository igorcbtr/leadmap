// Отпечаток удалённого клиента: только хэши, без названий и телефонов в открытом виде.
import { createHmac, randomBytes } from 'node:crypto';
import type { Repo } from '../db/repo.ts';
import type { Place } from '../types.ts';
import { identityKeys } from './identity.ts';

/** Соль своя у каждой установки. Это маскировка, а не защита: кто получил базу целиком, может перебрать телефоны. */
function salt(repo: Repo): string {
  repo.insertMeta('fingerprint_salt', randomBytes(32).toString('base64'));
  return repo.getMeta('fingerprint_salt')!;
}

const hash = (secret: string, key: string) => createHmac('sha256', secret).update(key).digest('base64url');

export function fingerprint(repo: Repo, place: Place): string[] {
  const secret = salt(repo);
  return identityKeys(place, true).map((key) => hash(secret, key));
}

/** Проверка «этот бизнес пользователь удалил» по списку хэшей и соли к нему. */
export function suppressedBy(secret: string, hashes: Set<string>) {
  return (place: Place) => hashes.size > 0 && identityKeys(place, false).some((key) => hashes.has(hash(secret, key)));
}

/** Убирает из списка бизнесы, которые пользователь удалил. */
export function withoutSuppressed<T extends Place>(repo: Repo, places: T[]): T[] {
  const suppressed = repo.suppressed();
  if (!suppressed.size) return places;
  const removed = suppressedBy(salt(repo), suppressed);
  return places.filter((place) => !removed(place));
}
