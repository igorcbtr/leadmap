import type { Lead, Place } from '@/lib/types.ts';
import { EMPTY_HISTORY, evaluate } from '@/lib/leads/evaluate.ts';

export const contact = (value: string, source = 'test') => ({ value, source });

export function place(patch: Partial<Place> & { id?: string } = {}): Place {
  return {
    id: 'p1', aliases: [], name: 'Salon Aurora', altNames: [], lat: 47.01, lon: 28.83,
    category: 'beauty_salon', basicCategory: 'personal_or_beauty_service', categoryGroup: 'lifestyle_services',
    address: { street: null, locality: null, region: null, postcode: null, country: null },
    phones: [], emails: [], websites: [], socials: [], brand: null, confidence: 0.9, operatingStatus: null,
    sources: ['meta'], osmId: null, ...patch,
  };
}

export const lead = (patch: Partial<Place> = {}): Lead => evaluate(place(patch), EMPTY_HISTORY, new Set());
