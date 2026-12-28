// Решает, один ли это бизнес. Цена ошибки несимметрична: лишний дубль терпим, а чужой сайт у бизнеса
// без сайта прячет клиента. Поэтому при сомнении записи остаются разными.
import type { Place } from '../types.ts';
import { hostOf, normalizeUrl, urlKind } from '../website/urls.ts';
import { coreWords, editRatio, nameWords, phoneKey, TYPE_WORDS } from './names.ts';

const FAMILIES: [string, RegExp][] = [
  ['pharmacy', /pharmac/],
  ['dental', /dental|dentist|orthodont/],
  ['medical', /hospital|clinic|doctor|medical|health|family_practice|outpatient|obstetric|surgery|weight_loss|diagnostic/],
  ['education', /school|college|university|education|library|campus|kindergarten|day_care/],
  ['lodging', /hotel|hostel|resort|guest_house|lodging|holiday_rental|apartment/],
  ['fuel', /gas_station|fuel/],
  ['auto', /car_|auto_|automotive|tire/],
  ['parking', /parking/],
  ['beauty', /salon|beauty|spa\b|^spa|nail|hair|barber|skin_care|tattoo/],
  ['food', /restaurant|cafe|coffee|bar$|^bar|pub|bakery|food|pizza|smoothie|dance_club|night_club/],
  ['sport', /gym|fitness|sport|stadium|soccer|bowling/],
  ['event', /event_venue|banquet/],
  ['worship', /worship|church|synagogue|mosque|monument|historic/],
  ['finance', /insurance|bank|financial|accountant/],
  ['shop', /store|shop$|_shop|mall|market|boutique|butcher/],
];
/** «Прочие услуги» и пустая категория ни о чём не говорят. */
const VAGUE = /^(professional_service|business|shopping|commercial_industrial|shopping_mall)?$/;

export function categoryFamily(category: string | null): string | null {
  if (!category || VAGUE.test(category)) return null;
  return FAMILIES.find(([, re]) => re.test(category))?.[0] ?? null;
}

export interface Candidate {
  place: Place;
  /** Слова каждого из названий записи. */
  names: string[][];
  phones: string[];
  /** Страницы бизнеса целиком: сайт и соцсети. */
  links: string[];
  hosts: string[];
  family: string | null;
  /** Слова улицы и населённого пункта. */
  local: string[];
}

export function candidate(place: Place): Candidate {
  const urls = [...place.websites, ...place.socials].map((c) => normalizeUrl(c.value)).filter((u): u is string => !!u);
  return {
    place,
    names: [place.name, ...place.altNames].map(nameWords),
    phones: place.phones.map((p) => phoneKey(p.value)).filter((p): p is string => !!p),
    links: urls.map((u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')),
    hosts: urls.filter((u) => urlKind(u) === 'own').map(hostOf),
    family: categoryFamily(place.category),
    local: nameWords(`${place.address.street ?? ''} ${place.address.locality ?? ''}`).filter((w) => w.length > 2),
  };
}

const share = <T>(a: T[], b: T[]) => a.some((x) => b.includes(x));
const sorted = (words: string[]) => [...words].sort().join(' ');
const types = (words: string[]) => [...new Set(words.map((w) => TYPE_WORDS.get(w)).filter(Boolean))] as string[];
const numbers = (words: string[]) => words.flatMap((w) => w.match(/\d+/g) ?? []);

export interface Links {
  samePhone: boolean;
  sameLink: boolean;
}

export const corroboration = (a: Candidate, b: Candidate): Links => ({
  samePhone: share(a.phones, b.phones),
  sameLink: share(a.links, b.links),
});

/** Признаки, при которых записи не объединяются, как бы ни были похожи названия. */
export function conflicts(a: Candidate, b: Candidate): boolean {
  const { samePhone, sameLink } = corroboration(a, b);
  const [x, y] = [a.names[0], b.names[0]];
  const [tx, ty] = [types(x), types(y)];
  if (tx.length && ty.length && !share(tx, ty)) return true;
  const [nx, ny] = [numbers(x), numbers(y)];
  // Номер дома в конце названия не отличает бизнес, если совпал телефон.
  if (nx.length && ny.length && !share(nx, ny) && !samePhone) return true;
  if (a.family && b.family && a.family !== b.family && !(samePhone && sorted(x) === sorted(y))) return true;
  // Разные свои сайты без общего телефона: два разных бизнеса.
  return a.hosts.length > 0 && b.hosts.length > 0 && !share(a.hosts, b.hosts) && !samePhone && !sameLink;
}

/** 0: названия не совпали; 1: частично; 2: почти; 3: то же самое. */
function nameLevel(x: string[], y: string[], place: Set<string>): { level: number; words: number } {
  if (!x.length || !y.length) return { level: 0, words: 0 };
  if (sorted(x) === sorted(y) || x.join('') === y.join('')) return { level: 3, words: x.length };
  const [cx, cy] = [coreWords(x, place), coreWords(y, place)];
  // Остались только вид заведения и место («Chisinau Hostel»): годится лишь полное совпадение.
  if (!cx.length || !cy.length) return { level: 0, words: 0 };
  const [jx, jy] = [cx.join(''), cy.join('')];
  if (jx === jy || sorted(cx) === sorted(cy)) return { level: 3, words: cx.length };
  const ratio = editRatio(jx, jy);
  // Разное начало («ProVector» и «EuroVector») меняет название, хотя букв различается мало.
  if (ratio >= 0.8 && jx[0] === jy[0] && Math.min(jx.length, jy.length) >= 5) return { level: 2, words: cx.length };
  const [small, big] = jx.length <= jy.length ? [cx, cy] : [cy, cx];
  const inside = small.join('').length >= 5 && (small.every((w) => big.includes(w)) || big.join('').startsWith(small.join('')));
  return inside || ratio >= 0.65 ? { level: 1, words: inside ? small.length : 0 } : { level: 0, words: 0 };
}

/**
 * Насколько b похоже на тот же бизнес, что и a: 0 значит разные. Расстояние уже проверено вызывающим;
 * near: записи в пределах радиуса для названий без общего телефона.
 */
export function sameBusiness(a: Candidate, b: Candidate, near: boolean, place: Set<string> = new Set()): number {
  const { samePhone, sameLink } = corroboration(a, b);
  if (!samePhone && !near) return 0;
  if (conflicts(a, b)) return 0;
  const local = new Set([...place, ...a.local, ...b.local]);
  let best = { level: 0, words: 0 };
  for (const x of a.names) {
    for (const y of b.names) {
      const next = nameLevel(x, y, local);
      if (next.level > best.level) best = next;
    }
  }
  const { level, words } = best;
  if (!level) return 0;
  const backed = samePhone || sameLink;
  const otherPhone = a.phones.length > 0 && b.phones.length > 0 && !samePhone;
  if (backed) return level + 1;
  // Вид заведения назван только у одного («VadiMar Sushi» и пекарня «VadiMar»): нужна та же категория.
  if (types(a.names[0]).length > 0 !== types(b.names[0]).length > 0 && a.place.category !== b.place.category) return 0;
  // Разные телефоны и ничего общего: только полное совпадение названия.
  if (otherPhone) return a.names.some((x) => b.names.some((y) => sorted(x) === sorted(y) || x.join('') === y.join(''))) ? level : 0;
  // Без подтверждения частичное совпадение принимается лишь по двум и более значимым словам.
  return level >= 2 || words >= 2 ? level : 0;
}
