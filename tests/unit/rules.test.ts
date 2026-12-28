import { describe, expect, it } from 'vitest';
import { channels, gate, isMessengerUrl } from '@/lib/outreach/channels.ts';
import { FALLBACK_RULE, needsConsent, ruleFor, RULES } from '@/lib/outreach/rules.ts';
import { contact, lead } from './helpers.ts';

describe('правила стран', () => {
  it.each(['MD', 'md', 'RU', 'GE', 'KZ', 'PT', '', null])('%s: нужно согласие или действуем осторожно', (country) => {
    expect(needsConsent(ruleFor(country))).toBe(true);
  });
  it('Украина: можно с возможностью отказа; неизвестная страна получает осторожное правило', () => {
    expect(needsConsent(ruleFor('UA'))).toBe(false);
    expect(ruleFor('PT')).toBe(FALLBACK_RULE);
  });
  it('у каждого правила есть дата, а «проверено» без ссылки не бывает', () => {
    for (const rule of RULES) {
      expect(rule.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (rule.verified === 'read') expect(rule.links.length).toBeGreaterThan(0);
      for (const link of rule.links) expect(link.url).toMatch(/^https:\/\//);
    }
  });
});

describe('каналы связи', () => {
  const business = lead({
    phones: [contact('+373 (22) 12-34-56'), contact('022 123456')],
    emails: [contact('hi@aurora.example'), contact('x@y.example?bcc=z@z.example')],
    socials: [contact('https://instagram.com/aurora'), contact('http://t.me/aurora')],
  });
  it('почта без подстановок, номера только с кодом страны, ссылки на мессенджеры из соцсетей', () => {
    expect(channels(business).map((c) => c.href)).toEqual([
      'mailto:hi@aurora.example', 'https://wa.me/37322123456', 'https://t.me/+37322123456', 'https://t.me/aurora',
    ]);
    expect(isMessengerUrl('https://instagram.com/aurora')).toBe(false);
  });
  const none = { doNotContact: false, consent: null };
  it('«не связываться» блокирует всё, даже с согласием', () => {
    expect(gate('email', 'UA', { doNotContact: true, consent: {} })).toEqual({ state: 'blocked' });
  });
  it('согласие открывает, без него предупреждение', () => {
    expect(gate('email', 'MD', none)).toEqual({ state: 'warn', reasons: ['law'] });
    expect(gate('email', 'MD', { ...none, consent: {} })).toEqual({ state: 'open' });
    expect(gate('email', 'UA', null)).toEqual({ state: 'open' });
    expect(gate('whatsapp', 'UA', null)).toEqual({ state: 'warn', reasons: ['whatsapp'] });
  });
});
