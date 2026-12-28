// Подписи категорий на языке интерфейса. Для неизвестной категории: группа и слова из ключа.
import * as en from '../i18n/categories.en.ts';
import * as ru from '../i18n/categories.ru.ts';
import { dict } from '../i18n/index.ts';
import type { UiLang } from '../i18n/lang.ts';

const GOVERNMENT = /^(government_office|police_station|fire_station|embassy|town_hall|courthouse|post_office|military_site|community_and_government|public_utility|public_school|elementary_school|middle_school|high_school|college_university|campus_building)$/;
const NONBUSINESS = /^(park|lake|river|mountain|monument|historic_site|public_plaza|playground|airport|bus_station|train_station|parking|botanical_garden|library|cemetery|forest|beach|island|.*place_of_worship|religious_organization|public_transit_facility_or_service|geographic_entities|stadium_arena|condominium)$/;

export function isGovernment(category: string | null, basic: string | null): boolean {
  return [category, basic].some((c) => !!c && GOVERNMENT.test(c));
}

export function isNonBusiness(category: string | null, basic: string | null, group: string | null): boolean {
  return group === 'geographic_entities' || [category, basic].some((c) => !!c && NONBUSINESS.test(c));
}

const humanize = (key: string) => key.replace(/^b2b_/, 'B2B: ').replace(/_/g, ' ');

const TABLES: Record<UiLang, { CATEGORY_GROUPS: Record<string, string>; CATEGORY_LABELS: Record<string, string> }> = { ru, en };

export function groupLabel(group: string | null, lang: UiLang): string {
  return (group && TABLES[lang].CATEGORY_GROUPS[group]) || dict(lang).otherGroup;
}

export function categoryLabel(category: string | null, basic: string | null, group: string | null, lang: UiLang): string {
  const labels = TABLES[lang].CATEGORY_LABELS;
  for (const key of [category, basic]) if (key && labels[key]) return labels[key];
  const key = category ?? basic;
  if (!key) return group ? groupLabel(group, lang) : dict(lang).categoryUnknown;
  return group ? `${groupLabel(group, lang)}: ${humanize(key)}` : humanize(key);
}
