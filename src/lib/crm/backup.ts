// Резервная копия личного режима: клиенты, настройки, отметки и проверки сайтов.
// Ключа Gemini, хэша пароля и сессий в копии нет и быть не может: файл собирается только из перечисленного здесь.
import { z } from 'zod';
import type { Repo } from '../db/repo.ts';
import { LANGS, TEXT_KINDS } from '../outreach/types.ts';
import { siteDraft } from '../site/schema.ts';
import { HIDDEN_REASONS, SITE_STATUSES, type Lead } from '../types.ts';
import { suppressedBy } from './fingerprint.ts';
import { STAGES, type Client, stampAfter } from './model.ts';
import { settingsSchema } from './schema.ts';
import { readSettings, writeSettings } from './settings.ts';

export const BACKUP_FORMAT = 'leadmap-backup';
export const BACKUP_MAX_BYTES = 20 * 1024 * 1024;

const nullable = z.string().nullable();
const contacts = z.array(z.object({ value: z.string(), source: z.string() }));
const mark = z.enum(['no_site', 'has_site', 'closed']);
const outcome = z.enum(['ok', 'dns_fail', 'refused', 'unverified']);

const lead = z.object({
  id: z.string().min(1),
  aliases: z.array(z.string()),
  name: z.string(),
  altNames: z.array(z.string()),
  lat: z.number(),
  lon: z.number(),
  category: nullable,
  basicCategory: nullable,
  categoryGroup: nullable,
  address: z.object({ street: nullable, locality: nullable, region: nullable, postcode: nullable, country: nullable }),
  phones: contacts,
  emails: contacts,
  websites: contacts,
  socials: contacts,
  brand: nullable,
  confidence: z.number().nullable(),
  operatingStatus: nullable,
  sources: z.array(z.string()),
  osmId: nullable,
  status: z.enum(SITE_STATUSES),
  evidence: z.array(
    z.object({ code: z.string(), params: z.record(z.string(), z.union([z.string(), z.number()])).optional(), at: z.string().optional() }),
  ),
  score: z.number(),
  reasons: z.array(z.object({ code: z.string(), delta: z.number() })),
  hidden: z.array(z.enum(HIDDEN_REASONS)),
  mark: z.object({ mark, url: nullable, at: z.string() }).nullable(),
  checkedAt: nullable,
}) satisfies z.ZodType<Lead>;

const savedText = z.object({ headline: z.string(), body: z.string(), source: z.enum(['template', 'gemini']) });
const textRef = z.object({ kind: z.enum(TEXT_KINDS), lang: z.enum(LANGS) });
const historyKind = z.enum([
  'saved', 'stage', 'notes', 'next', 'dncOn', 'dncOff', 'consent', 'consentRemoved', 'override', 'notified', 'notifiedRemoved',
  'draft', 'draftRemoved', 'text',
]);

export const clientSchema = z.object({
  id: z.string().min(1).max(100),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  stage: z.enum(STAGES),
  notes: z.string(),
  nextDate: z.iso.date().nullable(),
  nextText: z.string(),
  doNotContact: z.boolean(),
  consent: z.object({ date: z.string(), how: z.string() }).nullable(),
  notifiedAt: z.iso.date().nullable(),
  lead,
  history: z.array(z.object({ at: z.string(), kind: historyKind, detail: z.string().optional() })),
  draft: siteDraft.nullable(),
  prevDraft: siteDraft.nullable().optional(),
  draftEdited: z.boolean().optional(),
  texts: z.record(z.string(), savedText.extend({ edited: z.boolean(), prev: savedText.optional() })).optional(),
  lastText: textRef.optional(),
}) satisfies z.ZodType<Client>;

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(1),
  createdAt: z.iso.datetime(),
  clients: z.array(clientSchema).refine((list) => new Set(list.map((c) => c.id)).size === list.length),
  settings: settingsSchema,
  marks: z.array(z.object({ placeId: z.string().min(1), mark, url: nullable, at: z.string() })),
  checks: z.array(z.object({ placeId: z.string().min(1), url: z.string(), outcome, detail: nullable, at: z.string() })),
  /** Хэши удалённых бизнесов и соль к ним: без соли они бесполезны. */
  suppressed: z.object({ salt: nullable, hashes: z.array(z.string()) }),
});
export type Backup = z.infer<typeof backupSchema>;

export function buildBackup(repo: Repo, now = new Date().toISOString()): Backup {
  return {
    format: BACKUP_FORMAT,
    version: 1,
    createdAt: now,
    clients: repo.clients(),
    settings: readSettings(repo),
    ...repo.marksAndChecks(),
    suppressed: { salt: repo.getMeta('fingerprint_salt'), hashes: [...repo.suppressed()] },
  };
}

/**
 * Заменяет клиентов, настройки и отметки содержимым копии, одной транзакцией.
 * Удалённые бизнесы не возвращаются: список удалённых не теряется, а дополняется.
 */
export function restoreBackup(repo: Repo, backup: Backup): { clients: number; skipped: number } {
  const current = repo.suppressed();
  const currentSalt = repo.getMeta('fingerprint_salt');
  // Хэши с другой солью объединить нельзя. Тогда важнее те, что уже есть здесь.
  const usable = !!backup.suppressed.salt && (!current.size || backup.suppressed.salt === currentSalt);
  const salt = usable ? backup.suppressed.salt : currentSalt;
  const hashes = new Set(usable ? [...current, ...backup.suppressed.hashes] : current);

  const removed = salt ? suppressedBy(salt, hashes) : () => false;
  const skipped = backup.clients.filter((c) => removed(c.lead));
  const skippedIds = new Set(skipped.flatMap((c) => [c.lead.id, ...c.lead.aliases, c.lead.osmId]));
  const clients = backup.clients.filter((c) => !skipped.includes(c));

  repo.transaction(() => {
    // Восстановленное должно считаться свежее того, что сейчас на экране, иначе окно его не покажет.
    const current = new Map(repo.clients().map((c) => [c.id, c.updatedAt]));
    const now = new Date().toISOString();
    repo.clearUserData();
    for (const client of clients) {
      const was = current.get(client.id);
      const stale = was && Date.parse(was) > Date.parse(client.updatedAt);
      repo.saveClient(stale ? { ...client, updatedAt: stampAfter(was, now) } : client);
    }
    for (const m of backup.marks) if (!skippedIds.has(m.placeId)) repo.insertMark(m.placeId, m);
    for (const c of backup.checks) if (!skippedIds.has(c.placeId)) repo.addCheck(c.placeId, c);
    if (salt) repo.setMeta('fingerprint_salt', salt);
    repo.addSuppressed([...hashes]);
    writeSettings(repo, backup.settings);
  });
  repo.checkpoint();
  return { clients: clients.length, skipped: skipped.length };
}
