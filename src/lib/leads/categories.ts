// Подписи категорий на русском. Для неизвестной категории: группа и слова из ключа.
import { CATEGORY_GROUPS, CATEGORY_LABELS } from '../i18n/categories.ru.ts';

const GOVERNMENT = /^(government_office|police_station|fire_station|embassy|town_hall|courthouse|post_office|military_site|community_and_government|public_utility|public_school|elementary_school|middle_school|high_school|college_university|campus_building)$/;
const NONBUSINESS = /^(park|lake|river|mountain|monument|historic_site|public_plaza|playground|airport|bus_station|train_station|parking|botanical_garden|library|cemetery|forest|beach|island|.*place_of_worship|religious_organization|public_transit_facility_or_service|geographic_entities|stadium_arena|condominium)$/;

export function isGovernment(category: string | null, basic: string | null): boolean {
  return [category, basic].some((c) => !!c && GOVERNMENT.test(c));
}

export function isNonBusiness(category: string | null, basic: string | null, group: string | null): boolean {
  return group === 'geographic_entities' || [category, basic].some((c) => !!c && NONBUSINESS.test(c));
}

const humanize = (key: string) => key.replace(/^b2b_/, 'B2B: ').replace(/_/g, ' ');

export function groupLabel(group: string | null): string {
  return (group && CATEGORY_GROUPS[group]) || 'Прочее';
}

export function categoryLabel(category: string | null, basic: string | null, group: string | null): string {
  for (const key of [category, basic]) if (key && CATEGORY_LABELS[key]) return CATEGORY_LABELS[key];
  const key = category ?? basic;
  if (!key) return group ? groupLabel(group) : 'Вид деятельности не указан';
  return group ? `${groupLabel(group)}: ${humanize(key)}` : humanize(key);
}
