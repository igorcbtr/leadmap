// Что считать собственным сайтом, а что соцсетью или чужой площадкой.

export type UrlKind = 'own' | 'social' | 'platform';

const SOCIAL = [
  'facebook.com', 'fb.com', 'fb.me', 'instagram.com', 'tiktok.com', 'vk.com', 'vk.ru', 'ok.ru', 't.me', 'telegram.me',
  'wa.me', 'whatsapp.com', 'viber.com', 'youtube.com', 'youtu.be', 'twitter.com', 'x.com', 'linkedin.com',
  'pinterest.com', 'threads.net',
];

// Страницы-визитки, карты, каталоги, маркетплейсы, сокращатели: это не свой сайт.
const PLATFORM = [
  'taplink.cc', 'taplink.ws', 'linktr.ee', 'linktree.com', 'bio.link', 'mssg.me', 'hipolink.me', 'beacons.ai',
  '999.md', 'point.md', '2gis.ru', '2gis.com', '2gis.md', '2gis.kz', 'yandex.ru', 'yandex.md', 'yandex.kz',
  'google.com', 'google.md', 'goo.gl', 'g.page', 'share.google', 'maps.app.goo.gl', 'sites.google.com',
  'business.site', 'booking.com', 'tripadvisor.com', 'tripadvisor.ru', 'airbnb.com', 'olx.ua', 'olx.kz', 'amazon.com',
  'ozon.ru', 'wildberries.ru', 'kaspi.kz', 'prom.ua', 'bit.ly', 'tinyurl.com', '4sq.com', 'foursquare.com',
  'wikipedia.org', 'yelp.com', 'glovoapp.com', 'wolt.com', 'parkopedia.com', 'zoon.ru', 'yell.ru', 'avito.ru',
  'krisha.kz', 'profi.ru', 'yclients.com', 'dikidi.net', 'dikidi.ru', 'eda.yandex',
  // Онлайн-запись, меню и визитки.
  'alteg.io', 'altegio.me', 'blinq.me', 'choiceqr.com', 'otoqr.app', 'menusa.app', 'meniu.digital', 'meniudigital.ro',
  'uds.app', 'profeat.site', 'fresha.com', 'booksy.com', 'setmore.com', 'calendly.com', 'onelink.to', 'qrcodes.pro',
  'mrqz.me', 'mst.link', 'goo.su', 'clck.ru',
  // Площадки с файлами, формами и витринами.
  'anyflip.com', 'publuu.com', 'acrobat.adobe.com', 'jotform.com', 'typeform.com', 'apps.apple.com', 'soundcloud.com',
  'boosty.to', 'thepictaram.club', 'all.biz', 'prom.md', 'livra.md', 'etsy.com',
];

const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'mail.ru', 'inbox.ru', 'bk.ru', 'list.ru', 'internet.ru', 'yandex.ru', 'yandex.com',
  'yandex.md', 'yandex.kz', 'yandex.by', 'yandex.ua', 'ya.ru', 'rambler.ru', 'ukr.net', 'i.ua', 'meta.ua', 'bigmir.net',
  'tut.by', 'mail.by', 'mail.kz', 'mail.md', 'moldnet.md', 'mtc.md', 'starnet.md', 'moldtelecom.md', 'hotmail.com',
  'hotmail.ru', 'outlook.com', 'live.com', 'live.ru', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com',
  'gmx.com', 'gmx.de', 'gmx.net', 'web.de', 'mail.com', 'proton.me', 'protonmail.com', 'zoho.com', 'inbox.lv',
  'example.com',
]);

/** Приводит строку из источника к http(s)-адресу. Мусор даёт null. */
export function normalizeUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname.includes('.') && !url.hostname.startsWith('[')) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
}

const matches = (host: string, domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));

export function urlKind(url: string): UrlKind {
  const host = hostOf(url);
  if (matches(host, SOCIAL)) return 'social';
  if (matches(host, PLATFORM)) return 'platform';
  return 'own';
}

// Домен, написанный латиницей прямо в названии: «777TestWash.md».
const NAME_DOMAIN = /(?<![\p{L}\p{N}@.-])(?:[a-z0-9-]+\.)+(?:md|ru|ro|ua|kz|by|com|net|org|info|biz|su|uz|am|ge|az|kg|tj)(?![\p{L}\p{N}])/giu;

/** Домены из названия бизнеса, по которым можно искать сайт. */
export function nameDomains(name: string): string[] {
  const found = (name.match(NAME_DOMAIN) ?? []).map((d) => d.toLowerCase().replace(/^www\./, ''));
  return [...new Set(found)].filter((d) => {
    const url = normalizeUrl(d);
    return !!url && urlKind(url) === 'own';
  });
}

/** Домен почты, по которому можно искать сайт: не бесплатный ящик и не площадка. */
export function ownEmailDomain(email: string): string | null {
  const domain = email.trim().toLowerCase().split('@')[1];
  if (!domain || !domain.includes('.') || FREE_MAIL.has(domain) || /^(yahoo|hotmail|outlook)\./.test(domain)) return null;
  const url = normalizeUrl(domain);
  return url && urlKind(url) === 'own' ? domain : null;
}
