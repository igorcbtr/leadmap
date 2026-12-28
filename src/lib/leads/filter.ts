import { UI_LANGS } from '../i18n/lang.ts';
import type { HiddenReason, Lead, SiteStatus } from '../types.ts';
import { categoryLabel } from './categories.ts';

export interface Filters {
  statuses: SiteStatus[];
  /** '' | 'g:<группа>' | 'c:<категория>' */
  category: string;
  phone: boolean;
  email: boolean;
  minScore: number;
  text: string;
  showHidden: HiddenReason[];
}

/** По умолчанию видны только те, у кого сайт не найден. */
export const DEFAULT_FILTERS: Filters = {
  statuses: ['CONFIRMED_NO_SITE', 'LIKELY_NO_SITE', 'SITE_BROKEN', 'SOCIAL_ONLY', 'UNKNOWN'],
  category: '',
  phone: false,
  email: false,
  minScore: 0,
  text: '',
  showHidden: [],
};

export const categoryKey = (lead: Lead) => lead.category ?? lead.basicCategory ?? '';

const fold = (s: string) => s.toLowerCase().replace(/ё/g, 'е').normalize('NFD').replace(/\p{M}/gu, '');

export function filterLeads(leads: Lead[], filters: Filters): Lead[] {
  const statuses = new Set(filters.statuses);
  const shown = new Set(filters.showHidden);
  const text = fold(filters.text.trim());
  const [kind, value] = [filters.category.slice(0, 2), filters.category.slice(2)];
  return leads.filter(
    (lead) =>
      statuses.has(lead.status) &&
      lead.hidden.every((reason) => shown.has(reason)) &&
      (!filters.phone || lead.phones.length > 0) &&
      (!filters.email || lead.emails.length > 0) &&
      lead.score >= filters.minScore &&
      (kind !== 'g:' || lead.categoryGroup === value) &&
      (kind !== 'c:' || categoryKey(lead) === value) &&
      (!text ||
        fold(
          [lead.name, ...lead.altNames, lead.address.street, lead.address.locality, ...UI_LANGS.map((lang) => categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup, lang))]
            .filter(Boolean)
            .join(' '),
        ).includes(text)),
  );
}
