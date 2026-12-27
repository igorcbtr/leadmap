// Оценка перспективности 0..100 с причинами и признаки, по которым бизнес скрыт.
import type { HiddenReason, ManualMark, Place, ScoreReason, SiteStatus } from '../types.ts';
import { isGovernment, isNonBusiness } from './categories.ts';
import * as w from './weights.ts';

export interface ScoreInput {
  place: Place;
  status: SiteStatus;
  isChain: boolean;
  mark: ManualMark | null;
}

export interface ScoreResult {
  score: number;
  reasons: ScoreReason[];
  hidden: HiddenReason[];
}

export function scoreLead({ place, status, isChain, mark }: ScoreInput): ScoreResult {
  const reasons: ScoreReason[] = [];
  const hidden: HiddenReason[] = [];
  const add = (code: string, delta: number) => delta !== 0 && reasons.push({ code, delta });

  const government = isGovernment(place.category, place.basicCategory);
  const nonbusiness = !government && isNonBusiness(place.category, place.basicCategory, place.categoryGroup);
  const closed = mark === 'closed' || /closed/.test(place.operatingStatus ?? '');
  if (government) hidden.push('government');
  if (nonbusiness) hidden.push('nonbusiness');
  if (isChain) hidden.push('chain');
  if (closed) hidden.push('closed');

  if (closed) return { score: 0, reasons: [{ code: 'closed', delta: 0 }], hidden };

  add(`status_${status}`, w.STATUS_POINTS[status]);
  if (place.phones.length) add('phone', w.POINTS.phone);
  if (place.emails.length) add('email', w.POINTS.email);
  if (place.socials.length) add('social', w.POINTS.social);
  const kind = `${place.category ?? ''} ${place.basicCategory ?? ''}`.trim();
  const values = kind.split(' ').filter(Boolean);
  if (!government && !nonbusiness) {
    if (values.some((v) => w.HIGH_VALUE.test(v))) add('categoryHigh', w.POINTS.categoryHigh);
    else if (values.some((v) => w.MEDIUM_VALUE.test(v))) add('categoryMedium', w.POINTS.categoryMedium);
  }
  if ((place.confidence ?? 0) >= w.CONFIDENCE_HIGH) add('confidenceHigh', w.POINTS.confidenceHigh);
  else if ((place.confidence ?? 0) >= w.CONFIDENCE_MEDIUM) add('confidenceMedium', w.POINTS.confidenceMedium);
  if (isChain) add('chain', w.POINTS.chain);
  if (government) add('government', w.POINTS.government);
  if (nonbusiness) add('nonbusiness', w.POINTS.nonbusiness);

  const sum = reasons.reduce((s, r) => s + r.delta, 0);
  const cap = status === 'HAS_SITE' ? w.HAS_SITE_CAP : 100;
  return { score: Math.max(0, Math.min(cap, sum)), reasons, hidden };
}
