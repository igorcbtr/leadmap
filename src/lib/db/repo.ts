import type { DatabaseSync } from 'node:sqlite';
import type { Client } from '../crm/model.ts';
import type { Area, ManualMark, Mark, Place, ProbeOutcome, WebsiteCheck } from '../types.ts';
import type { History } from '../leads/evaluate.ts';

/** Сколько хранится бизнес, по которому пользователь ничего не делал. */
const PLACE_MS = 30 * 24 * 3600_000;

export interface UsageRow {
  at: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  costUsd: number;
  outcome: string;
}

export interface Cached<T> {
  data: T;
  fetchedAt: number;
}

export function createRepo(db: DatabaseSync) {
  const transaction = (fn: () => void) => {
    db.exec('BEGIN');
    try {
      fn();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  return {
    /** Всё или ничего. Внутри не вызывать то, что само открывает транзакцию. */
    transaction,
    getMeta(key: string): string | null {
      const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
      return row?.value ?? null;
    },
    setMeta(key: string, value: string) {
      db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
    },
    /** true, если значение записано впервые. */
    insertMeta(key: string, value: string): boolean {
      return db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').run(key, value).changes === 1;
    },

    addSession(tokenHash: string, expiresAt: number) {
      db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
      db.prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)').run(tokenHash, expiresAt);
    },
    hasSession(tokenHash: string): boolean {
      return !!db.prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?').get(tokenHash, Date.now());
    },
    deleteSession(tokenHash: string) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    },

    getCache<T>(key: string, maxAgeMs: number): Cached<T> | null {
      const row = db.prepare('SELECT data, fetched_at FROM cache WHERE key = ? AND fetched_at > ?').get(key, Date.now() - maxAgeMs) as
        | { data: string; fetched_at: number }
        | undefined;
      return row ? { data: JSON.parse(row.data) as T, fetchedAt: row.fetched_at } : null;
    },
    setCache(key: string, data: unknown, maxAgeMs = 30 * 24 * 3600_000) {
      db.prepare('DELETE FROM cache WHERE fetched_at < ?').run(Date.now() - maxAgeMs);
      db.prepare('INSERT OR REPLACE INTO cache (key, data, fetched_at) VALUES (?, ?, ?)').run(key, JSON.stringify(data), Date.now());
    },

    saveAreas(areas: Area[]) {
      const insert = db.prepare('INSERT OR REPLACE INTO areas (id, data, fetched_at) VALUES (?, ?, ?)');
      transaction(() => {
        for (const area of areas) insert.run(area.id, JSON.stringify(area), Date.now());
      });
    },
    getArea(id: string): Area | null {
      const row = db.prepare('SELECT data FROM areas WHERE id = ?').get(id) as { data: string } | undefined;
      return row ? (JSON.parse(row.data) as Area) : null;
    },

    savePlaces(items: { place: Place; isChain: boolean }[]) {
      const insert = db.prepare('INSERT OR REPLACE INTO places (id, data, is_chain, updated_at) VALUES (?, ?, ?, ?)');
      const now = Date.now();
      transaction(() => {
        // Старые записи без отметок и проверок не нужны: следующий поиск создаст их заново.
        db.prepare(
          `DELETE FROM places WHERE updated_at < ? AND id NOT IN (SELECT place_id FROM marks)
             AND id NOT IN (SELECT place_id FROM website_checks)`,
        ).run(now - PLACE_MS);
        for (const { place, isChain } of items) insert.run(place.id, JSON.stringify(place), isChain ? 1 : 0, now);
      });
    },
    getPlace(id: string): { place: Place; isChain: boolean } | null {
      const row = db.prepare('SELECT data, is_chain FROM places WHERE id = ?').get(id) as { data: string; is_chain: number } | undefined;
      return row ? { place: JSON.parse(row.data) as Place, isChain: !!row.is_chain } : null;
    },

    addCheck(placeId: string, check: WebsiteCheck) {
      db.prepare('INSERT INTO website_checks (place_id, url, outcome, detail, at) VALUES (?, ?, ?, ?, ?)').run(
        placeId, check.url, check.outcome, check.detail, check.at,
      );
    },
    setMark(placeId: string, mark: ManualMark | null, url: string | null) {
      if (!mark) db.prepare('DELETE FROM marks WHERE place_id = ?').run(placeId);
      else db.prepare('INSERT OR REPLACE INTO marks (place_id, mark, url, at) VALUES (?, ?, ?, ?)').run(placeId, mark, url, new Date().toISOString());
    },

    clients(): Client[] {
      return db.prepare('SELECT data FROM clients ORDER BY created_at').all().map((row) => JSON.parse((row as { data: string }).data) as Client);
    },
    getClient(id: string): Client | null {
      const row = db.prepare('SELECT data FROM clients WHERE id = ?').get(id) as { data: string } | undefined;
      return row ? (JSON.parse(row.data) as Client) : null;
    },
    saveClient(client: Client) {
      db.prepare('INSERT OR REPLACE INTO clients (id, data, created_at) VALUES (?, ?, ?)').run(client.id, JSON.stringify(client), client.createdAt);
    },
    /** Удаляет клиента и всё о нём, оставляя только отпечаток. */
    deleteClient(client: Client, hashes: string[]) {
      const ids = [client.lead.id, ...client.lead.aliases, ...(client.lead.osmId ? [client.lead.osmId] : [])];
      transaction(() => {
        db.prepare('DELETE FROM clients WHERE id = ?').run(client.id);
        const insert = db.prepare('INSERT OR IGNORE INTO suppressed (hash) VALUES (?)');
        for (const hash of hashes) insert.run(hash);
        for (const id of ids) {
          for (const table of ['places', 'website_checks', 'marks'] as const) {
            db.prepare(`DELETE FROM ${table} WHERE ${table === 'places' ? 'id' : 'place_id'} = ?`).run(id);
          }
          // Кэш поиска с этим бизнесом: следующий поиск загрузит область заново.
          db.prepare('DELETE FROM cache WHERE instr(data, ?) > 0').run(JSON.stringify(id));
        }
      });
      // Удалённое не должно остаться в журнале записи.
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    },
    suppressed(): Set<string> {
      return new Set(db.prepare('SELECT hash FROM suppressed').all().map((row) => (row as { hash: string }).hash));
    },

    marksAndChecks() {
      return {
        marks: db.prepare('SELECT place_id AS placeId, mark, url, at FROM marks').all().map((r) => ({ ...r })) as unknown as ({ placeId: string } & Mark)[],
        checks: db
          .prepare('SELECT place_id AS placeId, url, outcome, detail, at FROM website_checks ORDER BY id')
          .all()
          .map((r) => ({ ...r })) as unknown as ({ placeId: string } & WebsiteCheck)[],
      };
    },
    /** То, что заменяет восстановление из копии. Пароль, входы, кэш и расход на ИИ не трогаются. */
    clearUserData() {
      db.exec('DELETE FROM clients; DELETE FROM marks; DELETE FROM website_checks; DELETE FROM suppressed');
    },
    insertMark(placeId: string, m: Mark) {
      db.prepare('INSERT OR REPLACE INTO marks (place_id, mark, url, at) VALUES (?, ?, ?, ?)').run(placeId, m.mark, m.url, m.at);
    },
    addSuppressed(hashes: string[]) {
      const insert = db.prepare('INSERT OR IGNORE INTO suppressed (hash) VALUES (?)');
      for (const hash of hashes) insert.run(hash);
    },
    /** Удалённое не должно остаться в журнале записи. */
    checkpoint() {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    },

    addUsage(row: UsageRow): number {
      return Number(
        db.prepare(
          'INSERT INTO ai_usage (month, at, model, input_tokens, output_tokens, thought_tokens, cost_usd, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(row.at.slice(0, 7), row.at, row.model, row.inputTokens, row.outputTokens, row.thoughtTokens, row.costUsd, row.outcome).lastInsertRowid,
      );
    },
    updateUsage(id: number, row: Omit<UsageRow, 'at' | 'model'>) {
      db.prepare('UPDATE ai_usage SET input_tokens = ?, output_tokens = ?, thought_tokens = ?, cost_usd = ?, outcome = ? WHERE id = ?').run(
        row.inputTokens, row.outputTokens, row.thoughtTokens, row.costUsd, row.outcome, id,
      );
    },
    /** month: ГГГГ-ММ */
    spent(month: string): number {
      return (db.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM ai_usage WHERE month = ?').get(month) as { usd: number }).usd;
    },

    /** Все проверки и отметки. Их немного: они появляются только по действию пользователя. */
    history(): History {
      const checks: History['checks'] = new Map();
      for (const row of db.prepare('SELECT place_id, url, outcome, detail, at FROM website_checks ORDER BY at').all()) {
        const r = row as { place_id: string; url: string; outcome: ProbeOutcome; detail: string | null; at: string };
        const list = checks.get(r.place_id) ?? [];
        list.push({ url: r.url, outcome: r.outcome, detail: r.detail, at: r.at });
        checks.set(r.place_id, list);
      }
      const marks: History['marks'] = new Map();
      for (const row of db.prepare('SELECT place_id, mark, url, at FROM marks').all()) {
        const r = row as unknown as { place_id: string } & Mark;
        marks.set(r.place_id, { mark: r.mark, url: r.url, at: r.at });
      }
      return { checks, marks };
    },
  };
}

export type Repo = ReturnType<typeof createRepo>;
