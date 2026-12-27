// Сравнение названий: кириллица и латиница, юридические формы, общие слова вроде «аптека / farmacia».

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

// Уже в транслитерированном и «сложенном» виде (см. fold).
const GENERIC_WORDS = new Set([
  'apteka', 'farmacia', 'farmaci', 'pharmaci', 'pharmaci', 'salon', 'magazin', 'kafe', 'cafe', 'restoran', 'restaurant',
  'bar', 'studio', 'studia', 'klinika', 'clinica', 'clinic', 'centru', 'tsentr', 'centr', 'center', 'hotel', 'gostinitsa',
  'gostinica', 'servis', 'service', 'shop', 'store', 'market', 'kompania', 'company', 'firma', 'grup', 'group', 'the',
  'de', 'la', 'din', 'si', 'and', 'krasoti', 'beauti', 'stomatologia', 'stomatologie', 'dental', 'avtoservis',
  'autoservice', 'frizerie', 'parikmaherskaia',
]);

/** Приводит разные записи одного звука к одной: «Мелиция» и «Melicia» должны совпасть. */
function fold(word: string): string {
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

export function nameTokens(name: string): string[] {
  const latin = Array.from(
    name
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/й/g, 'и')
      .normalize('NFD')
      .replace(/\p{M}/gu, ''),
    (ch) => TRANSLIT[ch] ?? ch,
  ).join('');
  const words = latin
    .replace(/\b([a-z])\.\s?(?=[a-z]\b)/g, '$1') // s.r.l. -> srl
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !LEGAL_FORMS.has(w))
    .map(fold);
  const meaningful = words.filter((w) => !GENERIC_WORDS.has(w));
  return meaningful.length ? meaningful : words;
}

export function normalizedName(name: string): string {
  return nameTokens(name).join(' ');
}

const cache = new Map<string, Map<string, number>>();

function bigrams(s: string): Map<string, number> {
  let out = cache.get(s);
  if (out) return out;
  out = new Map();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  if (cache.size >= 50_000) cache.clear();
  cache.set(s, out);
  return out;
}

function dice(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const [left, right] = [bigrams(a), bigrams(b)];
  let shared = 0;
  for (const [g, n] of right) shared += Math.min(n, left.get(g) ?? 0);
  return (2 * shared) / (a.length + b.length - 2);
}

/** Похожесть 0..1 по уже нормализованным словам. */
export function tokenSimilarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const joinedA = a.join('');
  const joinedB = b.join('');
  if (joinedA === joinedB) return 1;
  const [small, big] = joinedA.length <= joinedB.length ? [a, b] : [b, a];
  // Короткое название целиком внутри длинного: все его слова есть в нём или с него начинается длинное.
  const short = small.join('');
  const contained =
    short.length >= 5 && small.every((t) => big.includes(t)) ? 0.85 : short.length >= 5 && big.join('').startsWith(short) ? 0.8 : 0;
  return Math.max(contained, dice(joinedA, joinedB));
}

export function nameSimilarity(a: string, b: string): number {
  return tokenSimilarity(nameTokens(a), nameTokens(b));
}

/** Телефон как набор цифр без префикса 00: для сравнения. */
export function phoneKey(phone: string): string | null {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '');
  return digits.length >= 7 ? digits.slice(-8) : null;
}
