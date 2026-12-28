// Правила связи по странам. Это подсказки, а не юридическая консультация. Тексты к ним в словарях.
// verified говорит, что именно проверено. Обновляя правило, обновите checkedAt и ссылки.

/** consent: сначала согласие; optout: можно, но с возможностью отказаться; unclear: не выяснено, действуем осторожно. */
export type Regime = 'consent' | 'optout' | 'unclear';

export type Verified =
  /** Текст нормы прочитан (источник в ссылке). */
  | 'read'
  /** Взято из исследования проекта (docs/PLAN.md), первоисточник здесь не проверен. */
  | 'notVerified';

export interface CountryRule {
  country: string;
  regime: Regime;
  verified: Verified;
  checkedAt: string;
  links: { title: string; url: string }[];
}

export const RULES: CountryRule[] = [
  {
    country: 'MD',
    regime: 'consent',
    verified: 'notVerified',
    checkedAt: '2026-12-27',
    links: [],
  },
  {
    country: 'RU',
    regime: 'consent',
    verified: 'read',
    checkedAt: '2026-12-28',
    links: [{ title: '38-ФЗ, ст. 18 (legalacts.ru)', url: 'https://legalacts.ru/doc/federalnyi-zakon-ot-13032006-n-38-fz-o/glava-2/statja-18/' }],
  },
  {
    country: 'GE',
    regime: 'consent',
    verified: 'notVerified',
    checkedAt: '2026-12-27',
    links: [],
  },
  {
    country: 'UA',
    regime: 'optout',
    verified: 'notVerified',
    checkedAt: '2026-12-28',
    links: [{ title: 'Закон 675-VIII (zakon.rada.gov.ua)', url: 'https://zakon.rada.gov.ua/laws/show/675-19' }],
  },
  {
    country: 'KZ',
    regime: 'unclear',
    verified: 'notVerified',
    checkedAt: '2026-12-27',
    links: [],
  },
];

/** Для страны не из списка и для записи без страны действует осторожное правило. */
export const FALLBACK_RULE: CountryRule = {
  country: '',
  regime: 'unclear',
  verified: 'notVerified',
  checkedAt: '2026-12-28',
  links: [],
};

export const ruleFor = (country: string | null): CountryRule =>
  RULES.find((r) => r.country === country?.trim().toUpperCase()) ?? FALLBACK_RULE;

export const needsConsent = (rule: CountryRule) => rule.regime !== 'optout';

/** Правила самих мессенджеров действуют в любой стране. */
export const PLATFORM_NOTES = {
  whatsapp: {
    checkedAt: '2026-12-28',
    url: 'https://whatsappbusiness.com/policy/',
  },
  telegram: {
    checkedAt: '2026-12-28',
    url: 'https://telegram.org/faq_spam',
  },
} as const;
