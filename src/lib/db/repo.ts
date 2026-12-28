import type { DatabaseSync } from 'node:sqlite';
import type { Area, ManualMark, Mark, Place, ProbeOutcome, WebsiteCheck } from '../types.ts';
import type { History } from '../leads/evaluate.ts';

/** Сколько хранится бизнес, по которому пользователь ничего не делал. */
const PLACE_MS = 30 * 24 * 3600_000;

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
