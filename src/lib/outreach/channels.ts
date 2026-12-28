// Способы написать бизнесу и что нужно, прежде чем открыть каждый.
import type { Lead } from '../types.ts';
import { hostOf, normalizeUrl } from '../website/urls.ts';
import { needsConsent, ruleFor } from './rules.ts';

export type ChannelKind = 'email' | 'whatsapp' | 'telegram' | 'viber';

export interface Channel {
  kind: ChannelKind;
  /** Кому: адрес или номер, как показать пользователю. */
  to: string;
  href: string;
}

const EMAIL = /^[^\s?&#]+@[^\s?&#]+\.[^\s?&#]+$/;
const MESSENGER_HOSTS: Record<string, ChannelKind> = {
  'wa.me': 'whatsapp', 'whatsapp.com': 'whatsapp', 'api.whatsapp.com': 'whatsapp', 't.me': 'telegram', 'telegram.me': 'telegram',
  'viber.com': 'viber',
};

export const isMessengerUrl = (raw: string) => {
  const url = normalizeUrl(raw);
  return !!url && hostOf(url) in MESSENGER_HOSTS;
};

export function channels(lead: Lead): Channel[] {
  const list: Channel[] = [];
  for (const { value } of lead.emails) if (EMAIL.test(value)) list.push({ kind: 'email', to: value, href: `mailto:${value}` });
  for (const { value } of lead.phones) {
    // Без «+» код страны неизвестен, и ссылка ушла бы не туда.
    if (!value.trim().startsWith('+')) continue;
    const digits = value.replace(/\D/g, '');
    if (digits.length < 8) continue;
    list.push({ kind: 'whatsapp', to: value, href: `https://wa.me/${digits}` });
    list.push({ kind: 'telegram', to: value, href: `https://t.me/+${digits}` });
  }
  for (const { value } of [...lead.socials, ...lead.websites]) {
    const url = normalizeUrl(value);
    if (url && isMessengerUrl(url)) list.push({ kind: MESSENGER_HOSTS[hostOf(url)], to: value, href: url.replace(/^http:/, 'https:') });
  }
  return [...new Map(list.map((c) => [c.href, c])).values()];
}

export type Gate =
  | { state: 'blocked' }
  | { state: 'open' }
  /** Сначала предупреждение: записать согласие или подтвердить. */
  | { state: 'warn'; reasons: ('law' | 'whatsapp')[] };

export function gate(kind: ChannelKind, country: string | null, client: { doNotContact: boolean; consent: unknown } | null): Gate {
  if (client?.doNotContact) return { state: 'blocked' };
  if (client?.consent) return { state: 'open' };
  const reasons: ('law' | 'whatsapp')[] = [];
  if (needsConsent(ruleFor(country))) reasons.push('law');
  if (kind === 'whatsapp') reasons.push('whatsapp');
  return reasons.length ? { state: 'warn', reasons } : { state: 'open' };
}
