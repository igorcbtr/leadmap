// Действия с клиентами на сервере.
import { randomUUID } from 'node:crypto';
import type { Repo } from '../db/repo.ts';
import { evaluate } from '../leads/evaluate.ts';
import type { Lead } from '../types.ts';
import { fingerprint, withoutSuppressed } from './fingerprint.ts';
import { identityIndex } from './identity.ts';
import { applyPatch, createClient, stampAfter, type Client, type Patch } from './model.ts';

/**
 * Сохраняет бизнес из результатов поиска. Данные берутся из базы, а не из браузера.
 * Уже сохранённый (даже под другим идентификатором) возвращается как есть.
 */
export function saveClient(repo: Repo, placeId: string, now = new Date().toISOString()): Client | null {
  const stored = repo.getPlace(placeId);
  if (!stored || !withoutSuppressed(repo, [stored.place]).length) return null;
  const existing = identityIndex(repo.clients(), (c) => c.lead)(stored.place);
  if (existing) return existing;
  const client = createClient(evaluate(stored.place, repo.history(), new Set(), stored.isChain), randomUUID(), now);
  repo.saveClient(client);
  return client;
}

export function patchClient(repo: Repo, id: string, patch: Patch, now = new Date().toISOString()): Client | null {
  const client = repo.getClient(id);
  if (!client) return null;
  const next = applyPatch(client, patch, now);
  if (next !== client) repo.saveClient(next);
  return next;
}

export function deleteClient(repo: Repo, id: string): boolean {
  const client = repo.getClient(id);
  if (!client) return false;
  repo.deleteClient(client, fingerprint(repo, client.lead));
  return true;
}

/** После проверки сайта или отметки копия клиента тоже обновляется. */
export function refreshClientLeads(repo: Repo, leads: Lead[]) {
  const byId = new Map(leads.map((l) => [l.id, l]));
  for (const client of repo.clients()) {
    const lead = byId.get(client.lead.id);
    if (lead) repo.saveClient({ ...client, lead, updatedAt: stampAfter(client.updatedAt, new Date().toISOString()) });
  }
}
