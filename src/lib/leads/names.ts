// Разбор названий: кириллица и латиница, юридические формы, виды заведений вроде «аптека / farmacia».

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ci', ш: 'sh', щ: 'sh',
  ъ: '', ы: 'i', ь: '', э: 'e', ю: 'iu', я: 'ia', і: 'i', ї: 'i', є: 'e', ґ: 'g', қ: 'k', ң: 'n', ө: 'o', ү: 'u',
  ұ: 'u', һ: 'h', ә: 'a', ғ: 'g', ў: 'u',
};

const LEGAL_FORMS = new Set([
  'srl', 'sa', 'ii', 'sc', 'sls', 'llc', 'ltd', 'inc', 'gmbh', 'ooo', 'oao', 'zao', 'pao', 'ao', 'ip', 'too', 'chp',
  'fe', 'ik', 'os', 'snc',
]);

/** Приводит разные записи одного звука к одной: «Мелиция» и «Melicia» должны совпасть. */
export function fold(word: string): string {
  return word
    .replace(/ts/g, 'c')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ya/g, 'ia')
    .replace(/yu/g, 'iu')
    .replace(/y/g, 'i')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/ck|q/g, 'k')
    .replace(/(.)\1+/g, '$1');
}

/** Все слова названия латиницей, без юридических форм. */
export function nameWords(name: string): string[] {
  const latin = Array.from(
    name
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/й/g, 'и')
      .normalize('NFD')
      .replace(/\p{M}/gu, ''),
    (ch) => TRANSLIT[ch] ?? ch,
  ).join('');
  return latin
    .replace(/\b([a-z])\.\s?(?=[a-z]\b)/g, '$1') // s.r.l. -> srl
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !LEGAL_FORMS.has(w))
    .map(fold);
}

const words = (list: string) => list.split(' ').map(fold);

/** Слова, называющие вид заведения. Разные виды в двух названиях означают разные бизнесы. */
const TYPE_LISTS: Record<string, string> = {
  pharmacy: 'apteka farmacia farmacie pharmacy',
  shop: 'magazin shop store market boutique butik supermarket hypermarket gipermarket minimarket',
  food: 'cafe kafe coffee restaurant restoran bar pub pizzeria pizza bistro sushi bakery pekarnia',
  lodging: 'hotel hostel gostinica gostinitsa aparthotel resort apartments',
  beauty: 'salon beauty nail hair barber barbershop haircut beard frizerie parikmaherskaia krasoti spa',
  dental: 'dental dent stomatologia stomatologie',
  medical: 'clinic clinica klinika medical medcentr',
  optic: 'optica optika optics',
  education: 'universitatea university gimnaziul liceul scoala school gradinita',
  auto: 'avtoservis autoservice avtomoika spalatorie',
  stadium: 'stadion stadionul arena',
};
export const TYPE_WORDS = new Map(Object.entries(TYPE_LISTS).flatMap(([type, list]) => words(list).map((w) => [w, type])));

/** Слова без собственного смысла. */
export const FILLER_WORDS = new Set(
  words('studio studia centru centrul tsentr centr center servis service kompania company firma grup group the de la din si and i a in comercial auto'),
);

/** Город и страна: не отличают один бизнес от другого. Города поиска добавляются из адресов записей. */
export const PLACE_WORDS = new Set(words('chisinau kishinev kishineu moldova moldovei md mun municipiul gorod'));

/** Слова, которыми называют услугу или товар, а не конкретный бизнес. */
const SERVICE_WORDS = new Set(
  words(
    'auto avto taxi taksi draperii perdele epilare epilatsiia depilare cu ceara sugaring shugaring manichiura pedichiura manikur pedikur unghii nogti ' +
      'reparatii reparatia remont vulcanizare shinomontaj croitorie atele flori cveti mobila mebel usi dveri ferestre okna termopane ' +
      'imprimare pechat copiere foto coafor tuns masaj masaj curatenie uborka himchistka kliuchi chei ceasuri chasi telefoane telefonov produse alimentare produkti',
  ),
);

/** Название целиком из общих слов: «Spălătorie auto», «Ремонт телефонов». */
export function isDescriptive(name: string): boolean {
  return nameWords(name).every((w) => SERVICE_WORDS.has(w) || TYPE_WORDS.has(w) || FILLER_WORDS.has(w) || PLACE_WORDS.has(w));
}

/** Название для подсчёта одинаковых: все слова по порядку, без города. */
export function normalizedName(name: string): string {
  const all = nameWords(name);
  const own = all.filter((w) => !PLACE_WORDS.has(w));
  return (own.length ? own : all).join(' ');
}

/** Только то, что отличает бизнес от других: без видов заведения, служебных слов и слов о месте. */
export function coreWords(words: string[], place: Set<string>): string[] {
  return words.filter((w) => !TYPE_WORDS.has(w) && !FILLER_WORDS.has(w) && !PLACE_WORDS.has(w) && !place.has(w) && !/^\d+$/.test(w));
}

/** Доля совпадения по расстоянию Левенштейна: 1 у равных строк. */
export function editRatio(a: string, b: string): number {
  if (a === b) return 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}

/** Телефон как набор цифр без префикса 00: для сравнения. */
export function phoneKey(phone: string): string | null {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '');
  return digits.length >= 7 ? digits.slice(-8) : null;
}
