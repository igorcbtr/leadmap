// Сборка демо и проверка её результата. Нарушение роняет команду, и выкладка не происходит.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { buildTarget } from '../src/lib/build/options.ts';
import { checkDemoBuild } from './check-demo-build.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, LEADMAP_DEMO_BUILD: '1', APP_MODE: 'demo' };
const run = (...args: string[]) => execFileSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });

run('scripts/copy-maplibre.mjs');
run('node_modules/next/dist/bin/next', 'build');

const dist = path.join(root, buildTarget(env).distDir);
// Ключ из .env.local тоже ищем в сборке. Значение нигде не печатается.
const local = path.join(root, '.env.local');
const fromFile = existsSync(local) ? parseEnv(readFileSync(local, 'utf8')).GEMINI_API_KEY : '';
const problems = checkDemoBuild(dist, root, [process.env.GEMINI_API_KEY ?? '', fromFile ?? '']);
if (problems.length) {
  console.error(`Демо-сборка не прошла проверку (${problems.length}):\n${problems.slice(0, 20).join('\n')}`);
  process.exit(1);
}
console.log(`Проверка демо-сборки пройдена: ${path.relative(root, dist)} без базы, DuckDB, Gemini, ключей и живых источников.`);
