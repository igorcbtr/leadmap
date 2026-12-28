// SQLite через встроенный node:sqlite. Весь SQL живёт в этой папке, чтобы позже можно было сменить базу.
import { chmodSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Каждая строка списка — следующая версия схемы. Старые не менять, только дописывать (этап 2: клиенты).
const MIGRATIONS = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
  CREATE TABLE areas (id TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at INTEGER NOT NULL);
  CREATE TABLE cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at INTEGER NOT NULL);
  CREATE TABLE places (id TEXT PRIMARY KEY, data TEXT NOT NULL, is_chain INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE website_checks (
    id INTEGER PRIMARY KEY, place_id TEXT NOT NULL, url TEXT NOT NULL, outcome TEXT NOT NULL, detail TEXT, at TEXT NOT NULL
  );
  CREATE INDEX website_checks_place ON website_checks (place_id);
  CREATE TABLE marks (place_id TEXT PRIMARY KEY, mark TEXT NOT NULL, url TEXT, at TEXT NOT NULL);
  `,
  `
  CREATE TABLE clients (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE suppressed (hash TEXT PRIMARY KEY);
  CREATE TABLE ai_usage (
    id INTEGER PRIMARY KEY, month TEXT NOT NULL, at TEXT NOT NULL, model TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, thought_tokens INTEGER NOT NULL,
    cost_usd REAL NOT NULL, outcome TEXT NOT NULL
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;
/** Для проверки перехода со старой схемы. */
export const migration = (index: number) => MIGRATIONS[index];

export function openDatabase(file: string): DatabaseSync {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') chmodSync(file, 0o600);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000; PRAGMA secure_delete = ON;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.exec(`BEGIN; ${MIGRATIONS[i]}; PRAGMA user_version = ${i + 1}; COMMIT;`);
  }
  return db;
}
