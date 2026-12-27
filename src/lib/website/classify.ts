// Статус сайта. Чистая функция: всё, что она знает, приходит аргументами.
import type { Evidence, Mark, Place, SiteStatus, WebsiteCheck } from '../types.ts';
import { hostOf, normalizeUrl, ownEmailDomain, urlKind } from './urls.ts';

/** Два отказа с такой разницей во времени считаются доказательством, что сайт не работает. */
export const BROKEN_GAP_MS = 24 * 60 * 60 * 1000;

export interface Classification {
  status: SiteStatus;
  evidence: Evidence[];
}

export interface SiteTargets {
  own: string[];
  social: string[];
  platform: string[];
  emailDomains: string[];
}

export function siteTargets(place: Pick<Place, 'websites' | 'socials' | 'emails'>): SiteTargets {
  const own = new Set<string>();
  const social = new Set<string>();
  const platform = new Set<string>();
  for (const { value } of [...place.websites, ...place.socials]) {
    const url = normalizeUrl(value);
    if (!url) continue;
    ({ own, social, platform })[urlKind(url)].add(url);
  }
  const emailDomains = new Set<string>();
  for (const { value } of place.emails) {
    const domain = ownEmailDomain(value);
    if (domain) emailDomains.add(domain);
  }
  return { own: [...own], social: [...social], platform: [...platform], emailDomains: [...emailDomains] };
}

export type CheckVerdict = 'alive' | 'broken' | 'failed_once' | 'unverified' | 'unchecked';

/** Итог истории проверок одного адреса. Живой ответ после отказов снимает подозрение. */
export function checkVerdict(checks: WebsiteCheck[]): { verdict: CheckVerdict; at?: string } {
  if (!checks.length) return { verdict: 'unchecked' };
  const sorted = [...checks].sort((a, b) => a.at.localeCompare(b.at));
  const lastOk = sorted.findLastIndex((c) => c.outcome === 'ok');
  const after = sorted.slice(lastOk + 1);
  const failures = after.filter((c) => c.outcome === 'dns_fail' || c.outcome === 'refused');
  const last = sorted[sorted.length - 1];
  if (!after.length) return { verdict: 'alive', at: last.at };
  if (failures.length >= 2) {
    const gap = Date.parse(failures[failures.length - 1].at) - Date.parse(failures[0].at);
    if (gap >= BROKEN_GAP_MS) return { verdict: 'broken', at: failures[failures.length - 1].at };
  }
  if (failures.length) return { verdict: 'failed_once', at: failures[failures.length - 1].at };
  return { verdict: lastOk >= 0 ? 'alive' : 'unverified', at: last.at };
}

export function classify(place: Place, checks: WebsiteCheck[] = [], mark: Mark | null = null): Classification {
  if (mark?.mark === 'no_site') return { status: 'CONFIRMED_NO_SITE', evidence: [{ code: 'manualNoSite', at: mark.at }] };
  if (mark?.mark === 'has_site') {
    return {
      status: 'HAS_SITE',
      evidence: [{ code: 'manualHasSite', at: mark.at, params: mark.url ? { url: mark.url } : undefined }],
    };
  }

  const targets = siteTargets(place);
  const checksFor = (url: string) => checks.filter((c) => c.url === url);
  const evidence: Evidence[] = [];

  if (targets.own.length) {
    let working = false;
    for (const url of targets.own) {
      const source = place.websites.find((w) => normalizeUrl(w.value) === url)?.source ?? '';
      const host = hostOf(url);
      evidence.push({ code: 'siteListed', params: { host, source } });
      const { verdict, at } = checkVerdict(checksFor(url));
      if (verdict !== 'unchecked') evidence.push({ code: `check_${verdict}`, params: { host }, at });
      if (verdict !== 'broken') working = true;
    }
    return { status: working ? 'HAS_SITE' : 'SITE_BROKEN', evidence };
  }

  // Сайт на домене почты: считается только после живого ответа.
  let emailUnknown = false;
  for (const domain of targets.emailDomains) {
    const results = [`https://${domain}/`, `http://${domain}/`].map((url) => checkVerdict(checksFor(url)));
    const alive = results.find((r) => r.verdict === 'alive');
    if (alive) return { status: 'HAS_SITE', evidence: [{ code: 'emailSiteAlive', params: { host: domain }, at: alive.at }] };
    const tried = results.find((r) => r.verdict === 'unverified');
    // Если хоть один из адресов домена «не удалось проверить», о домене ничего не известно.
    const dead = tried ? undefined : results.find((r) => r.verdict === 'broken' || r.verdict === 'failed_once');
    if (dead) {
      evidence.push({ code: 'emailSiteDead', params: { host: domain }, at: dead.at });
    } else {
      emailUnknown = true;
      evidence.push({ code: tried ? 'emailSiteUnverified' : 'emailDomain', params: { host: domain }, at: tried?.at });
    }
  }

  if (targets.social.length || targets.platform.length) {
    const hosts = [...new Set([...targets.social, ...targets.platform].map(hostOf))].slice(0, 4).join(', ');
    evidence.unshift({ code: 'onlySocial', params: { hosts } });
    if (place.osmId) evidence.push({ code: 'osmNoSite' });
    return { status: 'SOCIAL_ONLY', evidence };
  }

  evidence.unshift({ code: 'noSiteField' });
  if (place.osmId && place.sources.some((s) => s !== 'OSM')) {
    evidence.push({ code: 'osmNoSite' });
    if (!emailUnknown) return { status: 'LIKELY_NO_SITE', evidence };
  } else {
    evidence.push({ code: place.osmId ? 'osmOnly' : 'osmNotMatched' });
  }
  return { status: 'UNKNOWN', evidence };
}
