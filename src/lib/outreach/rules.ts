// Правила связи по странам. Это подсказки, а не юридическая консультация.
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
  note: string;
  checkedAt: string;
  links: { title: string; url: string }[];
}

export const RULES: CountryRule[] = [
  {
    country: 'MD',
    regime: 'consent',
    verified: 'notVerified',
    note: 'Молдова: рекламные письма и звонки требуют согласия, в том числе от юрлиц (закон 72/2025, ст. 124; закон 284/2004). Текст ст. 124 видели только в отрывках.',
    checkedAt: '2026-12-27',
    links: [],
  },
  {
    country: 'RU',
    regime: 'consent',
    verified: 'read',
    note: 'Россия: реклама по телефону, почте и сообщениями только с предварительного согласия (38-ФЗ «О рекламе», ст. 18, ч. 1; редакция от 04.08.2026, неофициальная копия).',
    checkedAt: '2026-12-28',
    links: [{ title: '38-ФЗ, ст. 18 (legalacts.ru)', url: 'https://legalacts.ru/doc/federalnyi-zakon-ot-13032006-n-38-fz-o/glava-2/statja-18/' }],
  },
  {
    country: 'GE',
    regime: 'consent',
    verified: 'notVerified',
    note: 'Грузия: нужно согласие получателя.',
    checkedAt: '2026-12-27',
    links: [],
  },
  {
    country: 'UA',
    regime: 'optout',
    verified: 'notVerified',
    note: 'Украина: коммерческое сообщение возможно, если получатель может отказаться от следующих (закон об электронной коммерции, ст. 10). Официальный текст здесь не открылся.',
    checkedAt: '2026-12-28',
    links: [{ title: 'Закон 675-VIII (zakon.rada.gov.ua)', url: 'https://zakon.rada.gov.ua/laws/show/675-19' }],
  },
  {
    country: 'KZ',
    regime: 'unclear',
    verified: 'notVerified',
    note: 'Казахстан: правила не выяснены. Считайте, что нужно согласие.',
    checkedAt: '2026-12-27',
    links: [],
  },
];

/** Для страны не из списка и для записи без страны действует осторожное правило. */
export const FALLBACK_RULE: CountryRule = {
  country: '',
  regime: 'unclear',
  verified: 'notVerified',
  note: 'Правила этой страны не проверены. Считайте, что сначала нужно согласие.',
  checkedAt: '2026-12-28',
  links: [],
};

export const ruleFor = (country: string | null): CountryRule =>
  RULES.find((r) => r.country === country?.trim().toUpperCase()) ?? FALLBACK_RULE;

export const needsConsent = (rule: CountryRule) => rule.regime !== 'optout';

/** Правила самих мессенджеров действуют в любой стране. */
export const PLATFORM_NOTES = {
  whatsapp: {
    note: 'WhatsApp: правила для бизнеса разрешают писать только тем, кто дал на это согласие.',
    checkedAt: '2026-12-28',
    url: 'https://whatsappbusiness.com/policy/',
  },
  telegram: {
    note: 'Telegram: если получатели жалуются на спам, аккаунт временно ограничивают.',
    checkedAt: '2026-12-28',
    url: 'https://telegram.org/faq_spam',
  },
} as const;
