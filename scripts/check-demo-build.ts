// Проверка результата сборки демо: в нём не должно быть базы, DuckDB, Gemini, ключей и живых источников.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Строки, которых не может быть ни в серверном, ни в клиентском коде демо. */
const CONTENT = [
  '@duckdb', 'DuckDBInstance', 'node:sqlite', 'DatabaseSync',
  '@google/genai', 'GoogleGenAI', 'generativelanguage', 'x-goog-api-key', 'GEMINI_API_KEY',
  'nominatim.openstreetmap.org', 'overpass.private.coffee', 'api/interpreter', 'overturemaps-us-west-2',
];

/** Файлы, которые не должны уехать на сервер вместе с демо. */
const TRACED: [RegExp, string][] = [
  [/node_modules\/@duckdb\//, 'DuckDB'],
  [/node_modules\/@google\/genai\//, 'Gemini SDK'],
  [/(^|\/)\.env(\.(?!example$)[\w.]+)?$/, 'файл окружения'],
  [/\.(db|db-wal|db-shm|sqlite|duckdb)$/, 'база данных'],
];

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });
}

/** Возвращает список нарушений. Значения секретов в нём не повторяются. */
export function checkDemoBuild(dist: string, root: string, secrets: string[] = []): string[] {
  const problems: string[] = [];
  const all = files(dist).filter((f) => !/^(cache|dev|diagnostics)\//.test(path.relative(dist, f)));
  const code = all.filter((f) => /\.(js|mjs|cjs|json|html|rsc|body)$/.test(f) && /^(server|static)\//.test(path.relative(dist, f)));
  if (!code.length) return [`В ${dist} нет результата сборки`];
  const data = path.join(root, 'data') + path.sep;

  for (const file of code.filter((f) => !f.endsWith('.nft.json'))) {
    const text = readFileSync(file, 'utf8');
    const name = path.relative(dist, file);
    for (const marker of CONTENT) if (text.includes(marker)) problems.push(`${name}: есть «${marker}»`);
    if (secrets.some((secret) => secret && text.includes(secret))) problems.push(`${name}: есть значение секретного ключа`);
  }
  for (const file of all.filter((f) => f.endsWith('.nft.json'))) {
    const { files: traced } = JSON.parse(readFileSync(file, 'utf8')) as { files: string[] };
    for (const item of traced) {
      const full = path.resolve(path.dirname(file), item);
      const found = TRACED.find(([pattern]) => pattern.test(full))?.[1] ?? (full.startsWith(data) ? 'папка data' : null);
      if (found) problems.push(`${path.relative(dist, file)}: в трассировке ${found} (${path.relative(root, full)})`);
    }
  }
  return problems;
}
