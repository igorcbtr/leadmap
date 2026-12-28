// Поиск как фоновая задача: сначала Overture (список сразу виден), потом сверка с OSM.
import { randomUUID } from 'node:crypto';
import { withoutSuppressed } from '../crm/fingerprint.ts';
import type { Repo } from '../db/repo.ts';
import { bboxAreaKm2, inGeometry } from '../geo.ts';
import { dedupe, matchOsm } from '../leads/dedupe.ts';
import { evaluateAll, strip } from '../leads/evaluate.ts';
import { FAILURE_MS } from '../sources/osm.ts';
import type { OsmSource, PlaceSource } from '../sources/types.ts';
import type { Area, Lead, OsmState, Place, SearchPhase, SearchSnapshot } from '../types.ts';

const CACHE_MS = 30 * 86_400_000;
const RELEASE_MS = 24 * 3600_000;
const KEEP_JOBS = 4;

export interface SearchOptions {
  repo: Repo;
  overture: PlaceSource;
  osm: OsmSource | null;
  maxAreaKm2: number;
  osmMaxAreaKm2: number;
  minConfidence: number;
}

export class AreaTooLarge extends Error {
  readonly km2: number;
  constructor(km2: number) {
    super('area too large');
    this.name = 'AreaTooLarge';
    this.km2 = km2;
  }
}

/** По имени, а не instanceof: в сборке Next служба и маршрут могут получить разные копии класса. */
export const isAreaTooLarge = (error: unknown): error is AreaTooLarge => error instanceof Error && error.name === 'AreaTooLarge';

interface Job {
  snapshot: Omit<SearchSnapshot, 'elapsedMs' | 'total' | 'leads'>;
  leads: Lead[];
  controller: AbortController;
  started: number;
  finished: number | null;
  done: Promise<void>;
}

export function createSearchService(options: SearchOptions) {
  const jobs = new Map<string, Job>();
  const { repo } = options;

  async function release(signal: AbortSignal): Promise<string> {
    const cached = repo.getCache<string>('overture:release', RELEASE_MS);
    if (cached) return cached.data;
    try {
      const latest = await options.overture.release(signal);
      repo.setCache('overture:release', latest);
      return latest;
    } catch (error) {
      // Список выпусков недоступен: берём последний известный.
      const known = repo.getCache<string>('overture:release', CACHE_MS);
      if (known) return known.data;
      throw error;
    }
  }

  async function overturePlaces(job: Job, force: boolean): Promise<Place[]> {
    const { bbox } = job.snapshot.area;
    const signal = job.controller.signal;
    const key = `overture:${bbox.map((v) => v.toFixed(4)).join(',')}:${options.minConfidence}`;
    const cached = force ? null : repo.getCache<{ release: string; places: Place[] }>(key, CACHE_MS);
    if (cached) {
      Object.assign(job.snapshot, { release: cached.data.release, fetchedAt: new Date(cached.fetchedAt).toISOString(), fromCache: true });
      return cached.data.places;
    }
    job.snapshot.phase = 'overture';
    const version = await release(signal);
    const places = await options.overture.places(bbox, version, options.minConfidence, signal);
    signal.throwIfAborted();
    repo.setCache(key, { release: version, places: withoutSuppressed(repo, places) });
    const fetchedAt = repo.getCache(key, CACHE_MS)!.fetchedAt;
    Object.assign(job.snapshot, { release: version, fetchedAt: new Date(fetchedAt).toISOString() });
    return places;
  }

  function publish(job: Job, places: Place[]) {
    job.leads = evaluateAll(withoutSuppressed(repo, places), repo.history());
    repo.savePlaces(job.leads.map((lead) => ({ place: strip(lead), isChain: lead.hidden.includes('chain') })));
    job.snapshot.version++;
  }

  async function withOsm(
    job: Job,
    base: Place[],
    inside: (p: Place) => boolean,
    force: boolean,
    onMerged: (places: Place[]) => void,
  ): Promise<OsmState> {
    if (!options.osm) return { state: 'skipped', reason: 'off' };
    if (bboxAreaKm2(job.snapshot.area.bbox) > options.osmMaxAreaKm2) {
      return { state: 'skipped', reason: 'tooLarge', max: options.osmMaxAreaKm2 };
    }
    job.snapshot.phase = 'osm';
    try {
      const result = await options.osm(job.snapshot.area.bbox, job.controller.signal, force);
      const reason = result.reason === 'down' ? 'down' : 'busy';
      if (result.failed >= result.total) return { state: 'failed', reason };
      const merged = matchOsm(base, result.places.filter(inside));
      publish(job, merged.places);
      onMerged(merged.places);
      const counts = { matched: merged.matched, added: merged.added };
      return result.failed ? { state: 'partial', ...counts, reason } : { state: 'ok', ...counts };
    } catch (error) {
      job.controller.signal.throwIfAborted();
      console.error('OSM:', error);
      return { state: 'failed', reason: 'down' };
    }
  }

  /** Готовый объединённый список: повторный поиск не пересчитывает дубли и пары. */
  function storedResult(key: string): { places: Place[]; osm: OsmState } | null {
    const stored = repo.getCache<{ places: Place[]; osm: OsmState }>(key, CACHE_MS);
    if (!stored) return null;
    // Неполную сверку через час пробуем повторить.
    const incomplete = stored.data.osm.state === 'partial' || stored.data.osm.state === 'failed';
    return incomplete && Date.now() - stored.fetchedAt > FAILURE_MS ? null : stored.data;
  }

  async function run(job: Job, force: boolean) {
    const { area } = job.snapshot;
    const inside = (p: Place) => !area.geometry || inGeometry(p.lon, p.lat, area.geometry);
    let phase: SearchPhase = 'done';
    try {
      const raw = await overturePlaces(job, force);
      const key = `result:${area.id}:${area.bbox.join(',')}:${job.snapshot.fetchedAt}:${options.osm ? 'osm' : 'no-osm'}`;
      const stored = force ? null : storedResult(key);
      if (stored) {
        publish(job, stored.places);
        job.snapshot.osm = stored.osm;
      } else {
        const base = dedupe(raw.filter(inside));
        publish(job, base);
        let merged = base;
        job.snapshot.osm = await withOsm(job, base, inside, force, (places) => (merged = places));
        repo.setCache(key, { places: withoutSuppressed(repo, merged), osm: job.snapshot.osm });
      }
    } catch (error) {
      if (job.controller.signal.aborted) phase = 'cancelled';
      else {
        console.error('Search:', error);
        phase = 'error';
        // Код, а не текст: снимок видят окна на разных языках.
        job.snapshot.error = 'overture';
      }
    }
    job.snapshot.phase = phase;
    job.finished = Date.now();
  }

  return {
    start(area: Area, force = false): string {
      const km2 = Math.round(bboxAreaKm2(area.bbox));
      if (km2 > options.maxAreaKm2) throw new AreaTooLarge(km2);
      // Пользователь один: новый поиск отменяет прежние.
      for (const job of jobs.values()) if (job.finished === null) job.controller.abort();
      const id = randomUUID();
      const job: Job = {
        snapshot: {
          id, phase: 'queued', area, startedAt: new Date().toISOString(), version: 0,
          release: null, fetchedAt: null, fromCache: false, osm: { state: 'pending' }, error: null,
        },
        leads: [],
        controller: new AbortController(),
        started: Date.now(),
        finished: null,
        done: Promise.resolve(),
      };
      jobs.set(id, job);
      for (const old of [...jobs.keys()].slice(0, -KEEP_JOBS)) jobs.delete(old);
      // Откладываем работу, чтобы ответ с номером задачи ушёл сразу.
      job.done = new Promise((resolve) => setImmediate(() => resolve(run(job, force))));
      return id;
    },

    /** since: версия списка, которая у клиента уже есть. */
    snapshot(id: string, since = 0): SearchSnapshot | null {
      const job = jobs.get(id);
      if (!job) return null;
      return {
        ...job.snapshot,
        elapsedMs: (job.finished ?? Date.now()) - job.started,
        total: job.leads.length,
        leads: job.snapshot.version > since ? job.leads : undefined,
      };
    },

    cancel(id: string): boolean {
      const job = jobs.get(id);
      job?.controller.abort();
      return !!job;
    },

    /** Отметка и проверка сайта видны и в готовых списках: следующий опрос не вернёт прежнюю запись. */
    update(leads: Lead[]) {
      const byId = new Map(leads.map((l) => [l.id, l]));
      for (const job of jobs.values()) {
        if (!job.leads.some((l) => byId.has(l.id))) continue;
        job.leads = job.leads.map((l) => byId.get(l.id) ?? l);
        job.snapshot.version++;
      }
    },

    /** Убирает удалённый бизнес из уже готовых списков. */
    forget() {
      for (const job of jobs.values()) {
        const rest = withoutSuppressed(repo, job.leads);
        if (rest.length === job.leads.length) continue;
        job.leads = rest;
        job.snapshot.version++;
      }
    },

    wait: (id: string) => jobs.get(id)?.done ?? Promise.resolve(),
  };
}
