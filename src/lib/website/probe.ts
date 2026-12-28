// Проверка «отвечает ли сайт». Только явный отказ (нет домена, соединение отклонено) говорит о поломке;
// 401, 403, 429, 5xx, таймаут и капча означают «не удалось проверить».
import { createQueue } from '../throttle.ts';
import type { Place, ProbeOutcome, WebsiteCheck } from '../types.ts';
import { siteTargets } from './classify.ts';
import { safeFetch, SafeFetchError, type SafeFetchOptions, type SafeResponse } from './safeFetch.ts';
import { hostOf } from './urls.ts';

export const HOST_INTERVAL_MS = 1000;
export const MAX_URLS_PER_PLACE = 3;

const CHALLENGE = /captcha|cf-challenge|challenge-platform|ddos-guard|just a moment/i;
const PARKED = /domain (is )?for sale|buy this domain|домен (продаётся|продается|припаркован)|parked (free|domain)/i;

export function judge(response: SafeResponse): { outcome: ProbeOutcome; detail: string } {
  const { status, contentType, body } = response;
  if (status < 200 || status >= 300) return { outcome: 'unverified', detail: `HTTP ${status}` };
  if (!/html/i.test(contentType)) return { outcome: 'unverified', detail: 'not html' };
  if (body.length < 20_000 && CHALLENGE.test(body)) return { outcome: 'unverified', detail: 'captcha' };
  if (PARKED.test(body)) return { outcome: 'unverified', detail: 'parked domain' };
  return { outcome: 'ok', detail: `HTTP ${status}` };
}

export function createProber(options: SafeFetchOptions) {
  const hosts = new Map<string, ReturnType<typeof createQueue>>();

  /**
   * Отказ по https ещё не поломка: сайт может работать только по http (а в источнике адрес часто записан
   * без схемы). Результат записывается на исходный адрес.
   */
  async function probeSite(url: string): Promise<WebsiteCheck> {
    const check = await probe(url);
    if (check.outcome !== 'refused' || !url.startsWith('https:')) return check;
    const plain = await probe(url.replace(/^https:/, 'http:'));
    return plain.outcome === 'refused' || plain.outcome === 'dns_fail' ? check : { ...plain, url };
  }

  function probe(url: string): Promise<WebsiteCheck> {
    const host = hostOf(url);
    let queue = hosts.get(host);
    if (!queue) hosts.set(host, (queue = createQueue(HOST_INTERVAL_MS)));
    return queue(async () => {
      let result: { outcome: ProbeOutcome; detail: string };
      try {
        result = judge(await safeFetch(url, options));
      } catch (error) {
        const reason = error instanceof SafeFetchError ? error.reason : 'error';
        result = {
          outcome: reason === 'dns_fail' || reason === 'refused' ? reason : 'unverified',
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      return { url, ...result, at: new Date().toISOString() };
    });
  }

  /** Что проверять у бизнеса: свои сайты, а если их нет — домен почты (https, потом http). */
  async function probePlace(place: Place): Promise<WebsiteCheck[]> {
    const targets = siteTargets(place);
    const checks: WebsiteCheck[] = [];
    for (const url of targets.own.slice(0, MAX_URLS_PER_PLACE)) checks.push(await probeSite(url));
    if (targets.own.length) return checks;
    for (const domain of [...targets.emailDomains, ...targets.nameDomains].slice(0, MAX_URLS_PER_PLACE)) {
      const secure = await probe(`https://${domain}/`);
      checks.push(secure);
      if (secure.outcome !== 'ok') checks.push(await probe(`http://${domain}/`));
    }
    return checks;
  }

  return { probe, probeSite, probePlace };
}
