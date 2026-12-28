// Overture Maps: parquet прямо из открытого S3 через DuckDB. Ключ не нужен.
import { DuckDBInstance } from '@duckdb/node-api';
import type { Repo } from '../db/repo.ts';
import { createQueue } from '../throttle.ts';
import type { BBox, Contact, Place } from '../types.ts';
import type { PlaceSource } from './types.ts';

const BUCKET = 'overturemaps-us-west-2';
const ROW_LIMIT = 80_000;
const RELEASE = /^\d{4}-\d{2}-\d{2}\.\d+$/;

/** Выпуски хранятся не больше 60 дней, поэтому номер всегда берётся из списка. */
export function parseReleases(xml: string): string[] {
  return [...xml.matchAll(/<Prefix>release\/([^<]+?)\/<\/Prefix>/g)]
    .map((m) => m[1])
    .filter((r) => RELEASE.test(r))
    .sort();
}

const folder = (release: string) => `s3://${BUCKET}/release/${release}/theme=places/type=place/`;

/** Файл выпуска и рамка его записей [запад, юг, восток, север]. */
export interface FileBox {
  file: string;
  bbox: BBox;
}

/** Где хранить рамки файлов: они узнаются один раз на выпуск. */
export interface FileIndexStore {
  get(release: string): FileBox[] | null;
  set(release: string, files: FileBox[]): void;
}

/** Хранилище в общем кэше базы: выпуск живёт не дольше 60 дней, запись кэша 30. */
export function cachedFileIndex(repo: Pick<Repo, 'getCache' | 'setCache'>): FileIndexStore {
  return {
    get: (release) => repo.getCache<FileBox[]>(`overture-files:${release}`, 30 * 86_400_000)?.data ?? null,
    set: (release, files) => repo.setCache(`overture-files:${release}`, files),
  };
}

/** Файлы, в которых могут быть записи из рамки. */
export function filesFor(index: FileBox[], [w, s, e, n]: BBox): string[] {
  return index.filter(({ bbox: b }) => b[0] <= e && b[2] >= w && b[1] <= n && b[3] >= s).map((f) => f.file);
}

export function fileIndexSql(release: string): string {
  if (!RELEASE.test(release)) throw new Error('bad query parameters');
  const stat = (fn: 'min' | 'max', column: string) =>
    `${fn}(stats_${fn}_value::DOUBLE) FILTER (WHERE path_in_schema = 'bbox, ${column}')`;
  return `SELECT file_name AS file, ${stat('min', 'xmin')} AS w, ${stat('min', 'ymin')} AS s, ${stat('max', 'xmin')} AS e, ${stat('max', 'ymin')} AS n
    FROM parquet_metadata('${folder(release)}*') GROUP BY file_name`;
}

/** files: читать только эти файлы выпуска; без списка читаются все. */
export function overtureSql(bbox: BBox, release: string, minConfidence: number, files?: string[]): string {
  const numbers = [...bbox, minConfidence];
  if (!RELEASE.test(release) || !numbers.every(Number.isFinite)) throw new Error('bad query parameters');
  const [w, s, e, n] = bbox;
  const prefix = folder(release);
  if (files && !files.every((f) => f.startsWith(prefix) && /^[\w.-]+$/.test(f.slice(prefix.length)))) throw new Error('bad file name');
  const source = files ? `[${files.map((f) => `'${f}'`).join(', ')}]` : `'${prefix}*'`;
  return `
    SELECT id, names."primary" AS name, map_values(names.common) AS common_names, confidence, websites, socials, emails, phones,
      brand.names."primary" AS brand, addresses, operating_status, basic_category, taxonomy."primary" AS category,
      taxonomy.hierarchy[1] AS category_group,
      list_transform(sources, lambda s: {'property': s.property, 'dataset': s.dataset}) AS sources,
      (bbox.xmin + bbox.xmax) / 2 AS lon, (bbox.ymin + bbox.ymax) / 2 AS lat
    FROM read_parquet(${source}, hive_partitioning = 0)
    WHERE bbox.xmin BETWEEN ${w} AND ${e} AND bbox.ymin BETWEEN ${s} AND ${n} AND confidence >= ${minConfidence}
    LIMIT ${ROW_LIMIT}`;
}

export interface OvertureRow {
  id: string;
  name: string | null;
  common_names: string[] | null;
  confidence: number | null;
  websites: string[] | null;
  socials: string[] | null;
  emails: string[] | null;
  phones: string[] | null;
  brand: string | null;
  addresses: { freeform?: string | null; locality?: string | null; region?: string | null; postcode?: string | null; country?: string | null }[] | null;
  operating_status: string | null;
  basic_category: string | null;
  category: string | null;
  category_group: string | null;
  sources: { property: string | null; dataset: string }[] | null;
  lon: number;
  lat: number;
}

const clean = (v: string | null | undefined) => {
  const text = v?.trim();
  return text && !text.startsWith('<<') ? text : null;
};

export function rowToPlace(row: OvertureRow): Place | null {
  const name = clean(row.name);
  if (!name) return null;
  const sources = row.sources ?? [];
  const main =
    sources.find((s) => !s.property && s.dataset !== 'Overture')?.dataset ??
    sources.find((s) => s.dataset !== 'Overture')?.dataset ??
    'Overture';
  const contacts = (field: string, values: string[] | null): Contact[] => {
    const own = sources.find((s) => s.property?.endsWith(`/${field}`))?.dataset;
    const source = `Overture (${own ?? main})`;
    return [...new Set((values ?? []).map((v) => v.trim()).filter(Boolean))].map((value) => ({ value, source }));
  };
  const address = row.addresses?.[0];
  return {
    id: row.id,
    aliases: [],
    name,
    altNames: [...new Set((row.common_names ?? []).filter((n) => n && n !== name))],
    lat: row.lat,
    lon: row.lon,
    category: row.category,
    basicCategory: row.basic_category,
    categoryGroup: row.category_group,
    address: {
      street: clean(address?.freeform),
      locality: clean(address?.locality),
      region: clean(address?.region),
      postcode: clean(address?.postcode),
      country: clean(address?.country),
    },
    phones: contacts('phones', row.phones),
    emails: contacts('emails', row.emails),
    websites: contacts('websites', row.websites),
    socials: contacts('socials', row.socials),
    brand: clean(row.brand),
    confidence: row.confidence,
    operatingStatus: row.operating_status,
    sources: [...new Set(sources.map((s) => s.dataset))],
    osmId: null,
  };
}

export function createOvertureSource(userAgent: string, store?: FileIndexStore): PlaceSource {
  // Не больше одного тяжёлого запроса одновременно.
  const queue = createQueue(0);
  let instance: Promise<DuckDBInstance> | null = null;

  async function connect() {
    instance ??= DuckDBInstance.create(':memory:').then(async (db) => {
      const connection = await db.connect();
      // Расширение httpfs скачивается с сервера DuckDB при первом запуске и дальше берётся с диска.
      await connection.run("INSTALL httpfs; LOAD httpfs; SET GLOBAL s3_region = 'us-west-2';");
      connection.closeSync();
      return db;
    });
    try {
      const connection = await (await instance).connect();
      await connection.run('LOAD httpfs');
      return connection;
    } catch (error) {
      instance = null;
      throw error;
    }
  }

  /** Рамки файлов выпуска из хранилища или из метаданных parquet. null: читать все файлы. */
  async function fileIndex(connection: Awaited<ReturnType<typeof connect>>, release: string): Promise<FileBox[] | null> {
    if (!store) return null;
    const known = store.get(release);
    if (known) return known;
    try {
      const reader = await connection.runAndReadAll(fileIndexSql(release));
      const rows = reader.getRowObjectsJson() as unknown as { file: string; w: number; s: number; e: number; n: number }[];
      const index = rows.map((r) => ({ file: r.file, bbox: [r.w, r.s, r.e, r.n] as BBox }));
      // Без статистики хотя бы у одного файла отбирать нельзя: можно потерять записи.
      if (!index.length || !index.every((f) => f.bbox.every(Number.isFinite))) return null;
      store.set(release, index);
      return index;
    } catch {
      return null;
    }
  }

  return {
    async release(signal) {
      const response = await fetch(`https://${BUCKET}.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/`, {
        headers: { 'User-Agent': userAgent },
        signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      });
      if (!response.ok) throw new Error(`Overture release list: HTTP ${response.status}`);
      const latest = parseReleases(await response.text()).at(-1);
      if (!latest) throw new Error('Overture release list is empty');
      return latest;
    },

    places(bbox, release, minConfidence, signal) {
      return queue(async () => {
        const connection = await connect();
        // Прерывание повторяется: команда, посланная до старта запроса, иначе потерялась бы.
        let timer: NodeJS.Timeout | undefined;
        const stop = () => {
          connection.interrupt();
          timer = setInterval(() => connection.interrupt(), 200);
        };
        signal.addEventListener('abort', stop, { once: true });
        try {
          signal.throwIfAborted();
          const index = await fileIndex(connection, release);
          signal.throwIfAborted();
          const files = index ? filesFor(index, bbox) : undefined;
          if (files && !files.length) return [];
          const reader = await connection.runAndReadAll(overtureSql(bbox, release, minConfidence, files));
          signal.throwIfAborted();
          const rows = reader.getRowObjectsJson() as unknown as OvertureRow[];
          return rows.map(rowToPlace).filter((p): p is Place => !!p);
        } finally {
          signal.removeEventListener('abort', stop);
          clearInterval(timer);
          connection.closeSync();
        }
      }, signal);
    },
  };
}
