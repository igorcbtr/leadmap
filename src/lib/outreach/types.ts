export const LANGS = ['ru', 'ro', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const TEXT_KINDS = ['message', 'reply', 'visit', 'flyer'] as const;
export type TextKind = (typeof TEXT_KINDS)[number];

/** Контакты самого фрилансера. Подставляются в готовый текст, в Gemini не уходят. */
export interface Sender {
  name: string;
  phone: string;
  email: string;
  link: string;
}

export const EMPTY_SENDER: Sender = { name: '', phone: '', email: '', link: '' };

export interface Settings {
  sender: Sender;
  aiLimitUsd: number;
}

export const DEFAULT_SETTINGS: Settings = { sender: EMPTY_SENDER, aiLimitUsd: 1 };

export interface AiStatus {
  /** Есть ли ключ. Сам ключ из сервера не выходит. */
  available: boolean;
  model: string;
  spentUsd: number;
}

export interface OutreachText {
  headline: string;
  body: string;
  source: 'template' | 'gemini';
  /** Почему вместо Gemini показан шаблон. */
  notice?: string;
}
