// Одна сборка сервисов на процесс.
import path from 'node:path';
import { config } from '../config.ts';
import { openDatabase } from '../db/index.ts';
import { createRepo } from '../db/repo.ts';
import { createNominatim } from '../geocode/nominatim.ts';
import { createWriter } from '../outreach/gemini.ts';
import { createSearchService } from '../search/service.ts';
import { createOsmSource } from '../sources/osm.ts';
import { cachedFileIndex, createOvertureSource } from '../sources/overture.ts';
import { createProber } from '../website/probe.ts';

function build() {
  const cfg = config();
  // Демо не должно открыть базу, что бы ни пошло не так выше.
  if (cfg.demo) throw new Error('В демо личные службы не запускаются');
  const repo = createRepo(openDatabase(path.join(cfg.dataDir, 'leadmap.db')));
  return {
    repo,
    geocoder: createNominatim({ url: cfg.nominatimUrl, userAgent: cfg.userAgent, repo }),
    search: createSearchService({
      repo,
      overture: createOvertureSource(cfg.userAgent, cachedFileIndex(repo)),
      osm: cfg.osmEnabled ? createOsmSource({ url: cfg.overpassUrl, userAgent: cfg.userAgent, repo }) : null,
      maxAreaKm2: cfg.maxAreaKm2,
      osmMaxAreaKm2: cfg.osmMaxAreaKm2,
      minConfidence: cfg.minConfidence,
    }),
    prober: createProber({ userAgent: cfg.userAgent }),
    writer: createWriter({ apiKey: cfg.geminiKey, model: cfg.geminiModel, repo }),
  };
}

// На globalThis: иначе перезагрузка модулей в dev плодит очереди и соединения.
const holder = globalThis as typeof globalThis & { __leadmap?: ReturnType<typeof build> };

export const app = () => (holder.__leadmap ??= build());
