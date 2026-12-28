// Живая проверка: настоящие Nominatim, Overture и Overpass. Запросы единичные, обычные тесты сюда не ходят.
//   npm run smoke                                   — Кишинёв, повтор из кэша
//   npm run smoke -- "Порту, Португалия" "Бельцы"   — свои места
// База временная (или SMOKE_DATA_DIR, чтобы сохранить кэш между запусками).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from '../src/lib/config.ts';
import { openDatabase } from '../src/lib/db/index.ts';
import { createRepo } from '../src/lib/db/repo.ts';
import { createNominatim } from '../src/lib/geocode/nominatim.ts';
import { bboxAreaKm2 } from '../src/lib/geo.ts';
import { DEFAULT_FILTERS, filterLeads } from '../src/lib/leads/filter.ts';
import { createSearchService } from '../src/lib/search/service.ts';
import { createOsmSource } from '../src/lib/sources/osm.ts';
import { cachedFileIndex, createOvertureSource } from '../src/lib/sources/overture.ts';
import { createProber } from '../src/lib/website/probe.ts';
import { siteTargets } from '../src/lib/website/classify.ts';
import { sleep } from '../src/lib/throttle.ts';
import type { Area, Lead } from '../src/lib/types.ts';

const queries = process.argv.slice(2);
const dir = process.env.SMOKE_DATA_DIR ?? mkdtempSync(path.join(tmpdir(), 'leadmap-smoke-'));
const cfg = config();
const repo = createRepo(openDatabase(path.join(dir, 'leadmap.db')));
const geocoder = createNominatim({ url: cfg.nominatimUrl, userAgent: cfg.userAgent, repo });
const search = createSearchService({
  repo,
  overture: createOvertureSource(cfg.userAgent, cachedFileIndex(repo)),
  osm: cfg.osmEnabled ? createOsmSource({ url: cfg.overpassUrl, userAgent: cfg.userAgent, repo }) : null,
  maxAreaKm2: cfg.maxAreaKm2,
  osmMaxAreaKm2: cfg.osmMaxAreaKm2,
  minConfidence: cfg.minConfidence,
});

const seconds = (from: number) => `${((performance.now() - from) / 1000).toFixed(2)} с`;

function summary(leads: Lead[]) {
  const by = (status: string) => leads.filter((l) => l.status === status).length;
  const noSite = leads.filter((l) => l.status !== 'HAS_SITE');
  return [
    `всего ${leads.length}`,
    `без сайта ${noSite.length}`,
    `из них с телефоном ${noSite.filter((l) => l.phones.length).length}`,
    `с почтой ${noSite.filter((l) => l.emails.length).length}`,
    `с соцсетью ${noSite.filter((l) => l.socials.length).length}`,
    `в списке по умолчанию ${filterLeads(leads, DEFAULT_FILTERS).length}`,
    `SOCIAL_ONLY ${by('SOCIAL_ONLY')}, LIKELY ${by('LIKELY_NO_SITE')}, UNKNOWN ${by('UNKNOWN')}, HAS_SITE ${by('HAS_SITE')}`,
  ].join('; ');
}

async function run(area: Area) {
  const started = performance.now();
  const id = search.start(area);
  while (!search.snapshot(id)!.version && !['done', 'error'].includes(search.snapshot(id)!.phase)) await sleep(100);
  console.log(`  первый список через ${seconds(started)}`);
  await search.wait(id);
  const result = search.snapshot(id)!;
  console.log(`  ${result.phase} за ${seconds(started)}, кэш: ${result.fromCache}, выпуск ${result.release}`);
  console.log(`  OSM: ${JSON.stringify(result.osm)}`);
  if (result.error) console.log(`  ошибка: ${result.error}`);
  console.log(`  ${summary(result.leads ?? [])}`);
  const overture = (result.leads ?? []).filter((l) => l.sources.some((s) => s !== 'OSM'));
  console.log(`  записей Overture ${overture.length}, из них с пустым полем сайта ${overture.filter((l) => !l.websites.length).length}`);
  return result;
}

let failed = false;
try {
  let first: Lead[] = [];
  for (const query of queries.length ? queries : ['Кишинёв']) {
    console.log(`\n«${query}»`);
    let started = performance.now();
    const areas = await geocoder.search(query);
    console.log(`  Nominatim: ${areas.length} вариантов за ${seconds(started)}`);
    const area = areas[0];
    if (!area) {
      failed = true;
      continue;
    }
    console.log(`  ${area.name} | ${area.kind} | ${Math.round(bboxAreaKm2(area.bbox))} км² | граница: ${area.geometry?.type ?? 'прямоугольник'}`);
    const result = await run(area);
    failed ||= result.phase !== 'done' || !result.total;
    if (!first.length) {
      first = result.leads ?? [];
      console.log('  повтор из кэша:');
      started = performance.now();
      await run(area);
    }
  }

  const sample = first.filter((l) => siteTargets(l).own.length).slice(0, 3);
  const prober = createProber({ userAgent: cfg.userAgent });
  console.log('\nПроверка трёх сайтов:');
  for (const lead of sample) {
    for (const check of await prober.probePlace(lead)) console.log(`  ${check.url} -> ${check.outcome} (${check.detail})`);
  }
} finally {
  if (!process.env.SMOKE_DATA_DIR) rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
