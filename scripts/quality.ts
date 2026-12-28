// Замер качества склейки, сетей и признаков сайта на настоящих записях.
// Сырые записи один раз скачиваются и лежат в data/quality: повторный замер не ходит в сеть.
//   npm run quality                 сводка
//   npm run quality -- --sample 60  ещё и случайная (но постоянная) выборка склеек для ручной проверки
//   npm run quality -- --osm        добавить сопоставление с OSM
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config } from '../src/lib/config.ts';
import { openDatabase } from '../src/lib/db/index.ts';
import { createRepo } from '../src/lib/db/repo.ts';
import { dedupe, matchOsm } from '../src/lib/leads/dedupe.ts';
import { EMPTY_HISTORY, evaluateAll } from '../src/lib/leads/evaluate.ts';
import { normalizedName } from '../src/lib/leads/names.ts';
import { createOsmSource } from '../src/lib/sources/osm.ts';
import { createOvertureSource } from '../src/lib/sources/overture.ts';
import type { BBox, Place } from '../src/lib/types.ts';
import { siteTargets } from '../src/lib/website/classify.ts';
import { hostOf } from '../src/lib/website/urls.ts';

const args = process.argv.slice(2);
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const bbox = (option('--bbox')?.split(',').map(Number) ?? [28.75, 46.95, 28.95, 47.08]) as BBox;
const release = option('--release') ?? '2026-12-16.0';
const sample = Number(option('--sample') ?? 0);

const cfg = config();
const dir = path.join(cfg.dataDir, 'quality');
mkdirSync(dir, { recursive: true });

async function cached<T>(name: string, load: () => Promise<T>): Promise<T> {
  const file = path.join(dir, `${name}-${release}-${bbox.join('_')}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as T;
  const started = Date.now();
  const value = await load();
  console.log(`${name}: скачано за ${((Date.now() - started) / 1000).toFixed(1)} с`);
  writeFileSync(file, JSON.stringify(value));
  return value;
}

const signal = new AbortController().signal;
const raw = await cached('overture', () => createOvertureSource(cfg.userAgent).places(bbox, release, cfg.minConfidence, signal));
const started = Date.now();
const merged = dedupe(raw);
console.log(`Overture: ${raw.length} записей, после склейки ${merged.length} (${Date.now() - started} мс)`);

const byId = new Map(raw.map((p) => [p.id, p]));
const describe = (p: Place) =>
  `${p.name} [${p.category}] ${p.phones[0]?.value ?? '-'} ${p.websites[0]?.value ?? p.socials[0]?.value ?? 'NOSITE'} @${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
const groups = merged.filter((p) => p.aliases.length).map((p) => [p.id, ...p.aliases].map((id) => byId.get(id)!));
const own = (p: Place) => siteTargets(p).own.length > 0;
const gotSite = groups.filter((g) => g.some(own) && !g.every(own));
console.log(`склеенных групп ${groups.length}, из них запись без своего сайта получила чужую с сайтом: ${gotSite.length}`);
console.log(`самая большая группа: ${Math.max(0, ...groups.map((g) => g.length))}`);

if (args.includes('--osm')) {
  const repo = createRepo(openDatabase(path.join(dir, 'osm.db')));
  const osm = await cached('osm', async () => {
    const result = await createOsmSource({ url: cfg.overpassUrl, userAgent: cfg.userAgent, repo })(bbox, signal, true);
    if (result.failed) throw new Error(`OSM неполный: ${result.failed}/${result.total}, ${result.reason}`);
    return result.places;
  });
  const match = matchOsm(merged, osm);
  console.log(`OSM: ${osm.length} объектов, совпало ${match.matched}, добавлено ${match.added}`);
  if (sample) {
    const osmById = new Map(osm.map((p) => [p.id, p]));
    const pairs = match.places.filter((p) => p.osmId && p.sources.some((s) => s !== 'OSM'));
    console.log(`\n== выборка пар с OSM (${Math.min(sample, pairs.length)} из ${pairs.length})`);
    for (const p of pick(pairs, sample, (x) => x.id)) {
      const others = p.aliases.filter((id) => osmById.has(id)).map((id) => describe(osmById.get(id)!));
      console.log(`- ${describe(byId.get(p.id)!)}  <=  ${others.join(' || ')}`);
    }
  }
}

/** Постоянная «случайная» выборка: порядок задаёт хэш идентификатора. */
function pick<T>(items: T[], n: number, id: (item: T) => string): T[] {
  const hash = (item: T) => createHash('sha1').update(id(item)).digest('hex');
  return [...items].sort((a, b) => hash(a).localeCompare(hash(b))).slice(0, n);
}

const leads = evaluateAll(merged, EMPTY_HISTORY);
const chained = new Map<string, number>();
for (const lead of leads) {
  if (!lead.hidden.includes('chain') || lead.status === 'HAS_SITE' || lead.brand) continue;
  const key = normalizedName(lead.name);
  chained.set(key, (chained.get(key) ?? 0) + 1);
}
const top = (map: Map<string, number>, n: number) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);
console.log(`\nскрыто как сеть без сайта и без бренда: ${[...chained.values()].reduce((a, b) => a + b, 0)}`);
console.log(top(chained, 60).map(([k, n]) => `${k}:${n}`).join(', '));

const hosts = new Map<string, number>();
for (const place of merged) for (const url of siteTargets(place).own) hosts.set(hostOf(url), (hosts.get(hostOf(url)) ?? 0) + 1);
console.log(`\nхостов «своих сайтов»: ${hosts.size}`);
console.log(top(hosts, 50).map(([k, n]) => `${k}:${n}`).join(', '));
if (args.includes('--hosts')) console.log([...hosts].filter(([, n]) => n === 1).map(([k]) => k).sort().join(' '));

const shown = leads.filter((l) => !l.hidden.length && l.status !== 'HAS_SITE');
console.log(`\nв списке по умолчанию ${shown.length}; балл >=90: ${shown.filter((l) => l.score >= 90).length}, >=80: ${shown.filter((l) => l.score >= 80).length}`);
console.log(shown.slice(0, 12).map((l) => `${l.score} ${l.status} ${l.name}`).join('; '));

if (sample) {
  console.log(`\n== выборка склеек (${Math.min(sample, groups.length)} из ${groups.length})`);
  for (const group of pick(groups, sample, (g) => g[0].id)) console.log(`- ${group.map(describe).join('  ||  ')}`);
  console.log(`\n== все склейки, где запись без сайта получила сайт (${gotSite.length})`);
  for (const group of gotSite) console.log(`* ${group.map(describe).join('  ||  ')}`);
}
