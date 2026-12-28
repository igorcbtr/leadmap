import { describe, expect, it } from 'vitest';
import { evidenceText } from '@/lib/i18n/index.ts';
import type { WebsiteCheck } from '@/lib/types.ts';
import { classify, siteTargets } from '@/lib/website/classify.ts';
import { normalizeUrl, ownEmailDomain, urlKind } from '@/lib/website/urls.ts';
import { contact, place } from './helpers.ts';

const check = (url: string, outcome: WebsiteCheck['outcome'], day: number, hour = 10): WebsiteCheck => ({
  url, outcome, detail: null, at: `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`,
});
const site = place({ websites: [contact('https://aurora.example')] });
const url = 'https://aurora.example/';

describe('домен в названии и чужие площадки', () => {
  const social = [contact('https://instagram.com/a')];
  it('до проверки объясняет признак и не называет бизнес «только соцсети»', () => {
    const result = classify(place({ name: '777TestWash.md', socials: social }));
    expect(result.status).toBe('UNKNOWN');
    expect(result.evidence.map((e) => e.code)).toContain('nameDomain');
  });
  it('живой ответ значит, что сайт есть', () => {
    const check = { url: 'https://777testwash.md/', outcome: 'ok' as const, detail: '', at: '2026-12-01T00:00:00Z' };
    expect(classify(place({ name: '777TestWash.md', socials: social }), [check]).status).toBe('HAS_SITE');
  });
  it('площадки из названия и сокращения доменом не считаются', () => {
    for (const name of ['Магазин 999.md', 'S.R.L. Ion', 'Bloc nr.1']) expect(siteTargets(place({ name })).nameDomains).toEqual([]);
  });
  it.each(['https://b1.alteg.io/company/1', 'https://blinq.me/x', 'https://online.anyflip.com/x/'])('%s не свой сайт', (url) => {
    expect(classify(place({ websites: [contact(url)] })).status).toBe('SOCIAL_ONLY');
  });
});

describe('urls', () => {
  it('отличает свой сайт от соцсетей и площадок', () => {
    expect(urlKind('https://www.facebook.com/x')).toBe('social');
    expect(urlKind('https://m.vk.com/x')).toBe('social');
    for (const u of ['https://taplink.cc/x', 'https://999.md/ru/1', 'https://linktr.ee/x']) expect(urlKind(u)).toBe('platform');
    expect(urlKind('https://aurora.example')).toBe('own');
    // Похожее окончание домена не делает сайт соцсетью.
    expect(urlKind('https://notfacebook.com')).toBe('own');
  });
  it('нормализует адреса и отбрасывает мусор', () => {
    expect(normalizeUrl('aurora.example')).toBe(url);
    for (const bad of ['', 'нет', 'ftp://a.example', 'javascript:alert(1)', 'a b.md']) expect(normalizeUrl(bad)).toBeNull();
  });
  it('бесплатная почта не даёт домен сайта', () => {
    expect(ownEmailDomain('a@gmail.com')).toBeNull();
    expect(ownEmailDomain('a@mail.ru')).toBeNull();
    expect(ownEmailDomain('a@aurora.example')).toBe('aurora.example');
  });
});

describe('classify', () => {
  it('свой сайт: HAS_SITE', () => expect(classify(site).status).toBe('HAS_SITE'));
  it('только соцсеть: SOCIAL_ONLY, где бы она ни лежала', () => {
    expect(classify(place({ websites: [contact('https://instagram.com/a')] })).status).toBe('SOCIAL_ONLY');
    expect(classify(place({ socials: [contact('https://facebook.com/a')] })).status).toBe('SOCIAL_ONLY');
  });
  it('пусто и без других признаков: UNKNOWN, и нигде не сказано «сайта нет»', () => {
    const result = classify(place());
    expect(result.status).toBe('UNKNOWN');
    expect(result.evidence.map((e) => evidenceText(e, 'ru')).join(' ')).not.toMatch(/сайта нет/i);
  });
  it('пусто в Overture и у пары в OSM: LIKELY_NO_SITE', () => {
    const matched = place({ osmId: 'osm:n1', sources: ['meta', 'OSM'] });
    expect(classify(matched).status).toBe('LIKELY_NO_SITE');
    // Объект только из OSM ничего не доказывает.
    expect(classify(place({ osmId: 'osm:n1', sources: ['OSM'] })).status).toBe('UNKNOWN');
  });
  it('почта на своём домене мешает выводу, пока домен не проверен', () => {
    const p = place({ osmId: 'osm:n1', sources: ['meta', 'OSM'], emails: [contact('info@aurora.example')] });
    expect(classify(p).status).toBe('UNKNOWN');
    expect(classify(p, [check(url, 'ok', 1)]).status).toBe('HAS_SITE');
    expect(classify(p, [check(url, 'dns_fail', 1), check('http://aurora.example/', 'dns_fail', 1)]).status).toBe('LIKELY_NO_SITE');
    expect(classify(p, [check(url, 'unverified', 1)]).status).toBe('UNKNOWN');
    expect(classify(p, [check(url, 'refused', 1), check('http://aurora.example/', 'unverified', 1)]).status).toBe('UNKNOWN');
  });
  it('SITE_BROKEN только после двух отказов с разницей не меньше суток', () => {
    expect(classify(site, [check(url, 'dns_fail', 1)]).status).toBe('HAS_SITE');
    expect(classify(site, [check(url, 'dns_fail', 1), check(url, 'refused', 1, 20)]).status).toBe('HAS_SITE');
    expect(classify(site, [check(url, 'dns_fail', 1), check(url, 'refused', 2, 11)]).status).toBe('SITE_BROKEN');
  });
  it('401, 403, 429, таймаут и капча не считаются поломкой', () => {
    expect(classify(site, [check(url, 'unverified', 1), check(url, 'unverified', 9)]).status).toBe('HAS_SITE');
  });
  it('живой ответ между отказами сбрасывает счёт', () => {
    const checks = [check(url, 'dns_fail', 1), check(url, 'ok', 2), check(url, 'dns_fail', 3)];
    expect(classify(site, checks).status).toBe('HAS_SITE');
  });
  it('один из двух сайтов жив: HAS_SITE', () => {
    const two = place({ websites: [contact('https://aurora.example'), contact('https://aurora2.example')] });
    expect(classify(two, [check(url, 'dns_fail', 1), check(url, 'dns_fail', 3)]).status).toBe('HAS_SITE');
  });
  it('CONFIRMED_NO_SITE только по ручной отметке, и она сильнее данных', () => {
    expect(classify(site, [], { mark: 'no_site', url: null, at: '2026-12-01' }).status).toBe('CONFIRMED_NO_SITE');
    expect(classify(place(), [], { mark: 'has_site', url: null, at: '2026-12-01' }).status).toBe('HAS_SITE');
  });
  it('у каждого признака есть текст', () => {
    const all = [
      classify(site, [check(url, 'dns_fail', 1)]),
      classify(place({ emails: [contact('a@aurora.example')], socials: [contact('t.me/a')] })),
    ].flatMap((c) => c.evidence);
    for (const e of all) expect(evidenceText(e, 'ru')).not.toBe(e.code);
  });
});
