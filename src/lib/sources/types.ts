import type { BBox, Place } from '../types.ts';

/** Источник бизнесов по прямоугольнику. */
export interface PlaceSource {
  release(signal: AbortSignal): Promise<string>;
  places(bbox: BBox, release: string, minConfidence: number, signal: AbortSignal): Promise<Place[]>;
}

export interface OsmResult {
  places: Place[];
  /** Сколько частичных запросов не удалось и почему. */
  failed: number;
  total: number;
  reason: 'busy' | 'down' | null;
}

/** retryFailed: заново спросить участки, на которые сервер недавно отказал. */
export type OsmSource = (bbox: BBox, signal: AbortSignal, retryFailed?: boolean) => Promise<OsmResult>;
