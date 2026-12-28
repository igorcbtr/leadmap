// Общие типы. Модуль без зависимостей: им пользуются сервер, браузер и скрипты.

export type SiteStatus =
  | 'HAS_SITE'
  | 'SOCIAL_ONLY'
  | 'SITE_BROKEN'
  | 'UNKNOWN'
  | 'LIKELY_NO_SITE'
  | 'CONFIRMED_NO_SITE';

export const SITE_STATUSES: readonly SiteStatus[] = [
  'CONFIRMED_NO_SITE',
  'LIKELY_NO_SITE',
  'SITE_BROKEN',
  'SOCIAL_ONLY',
  'UNKNOWN',
  'HAS_SITE',
];

/** Значение контакта и набор данных, из которого он пришёл. */
export interface Contact {
  value: string;
  source: string;
}

export interface Address {
  street: string | null;
  locality: string | null;
  region: string | null;
  postcode: string | null;
  country: string | null;
}

/** Бизнес из источников, без выводов приложения. */
export interface Place {
  id: string;
  /** Идентификаторы объединённых дублей: по ним тоже ищутся отметки и проверки. */
  aliases: string[];
  name: string;
  altNames: string[];
  lat: number;
  lon: number;
  category: string | null;
  basicCategory: string | null;
  categoryGroup: string | null;
  address: Address;
  phones: Contact[];
  emails: Contact[];
  websites: Contact[];
  socials: Contact[];
  brand: string | null;
  confidence: number | null;
  operatingStatus: string | null;
  sources: string[];
  /** Найдена ли пара в OpenStreetMap (или объект взят из OSM). */
  osmId: string | null;
}

export type ManualMark = 'no_site' | 'has_site' | 'closed';

export interface Mark {
  mark: ManualMark;
  url: string | null;
  at: string;
}

export type ProbeOutcome = 'ok' | 'dns_fail' | 'refused' | 'unverified';

export interface WebsiteCheck {
  /** Адрес, который проверяли, в нормальном виде (см. normalizeUrl). */
  url: string;
  outcome: ProbeOutcome;
  detail: string | null;
  at: string;
}

/** Признак: код и параметры. Текст берётся из словаря, чтобы потом перевести интерфейс. */
export interface Evidence {
  code: string;
  params?: Record<string, string | number>;
  at?: string;
}

export type HiddenReason = 'government' | 'nonbusiness' | 'chain' | 'closed';

export const HIDDEN_REASONS: readonly HiddenReason[] = ['government', 'nonbusiness', 'chain', 'closed'];

export interface ScoreReason {
  code: string;
  delta: number;
}

/** Бизнес с выводами приложения: то, что видит интерфейс. */
export interface Lead extends Place {
  status: SiteStatus;
  evidence: Evidence[];
  score: number;
  reasons: ScoreReason[];
  hidden: HiddenReason[];
  mark: Mark | null;
  checkedAt: string | null;
}

/** [запад, юг, восток, север] */
export type BBox = [number, number, number, number];

export interface PolygonGeometry {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
}

export interface Area {
  id: string;
  name: string;
  kind: string;
  bbox: BBox;
  geometry: PolygonGeometry | null;
  /** Вокзал, остановка, аэропорт: не выбирается без подтверждения. */
  transport?: boolean;
}

export type SearchPhase = 'queued' | 'overture' | 'osm' | 'done' | 'error' | 'cancelled';

/** Почему сверки нет или она неполная. Текст выбирает интерфейс. */
export type OsmReason = 'off' | 'tooLarge' | 'down' | 'busy';

export type OsmState =
  | { state: 'pending' }
  | { state: 'ok'; matched: number; added: number }
  | { state: 'partial'; matched: number; added: number; reason: OsmReason; max?: number }
  | { state: 'failed'; reason: OsmReason; max?: number }
  | { state: 'skipped'; reason: OsmReason; max?: number };

export interface SearchSnapshot {
  id: string;
  phase: SearchPhase;
  area: Area;
  startedAt: string;
  elapsedMs: number;
  /** Растёт, когда меняется список: клиент забирает его только при новой версии. */
  version: number;
  total: number;
  release: string | null;
  fetchedAt: string | null;
  fromCache: boolean;
  osm: OsmState;
  error: string | null;
  leads?: Lead[];
}
