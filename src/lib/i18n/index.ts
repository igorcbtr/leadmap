// Выбор словаря и форматы, зависящие от языка интерфейса. Язык текстов клиенту (RU/RO/EN) отдельный.
import type { Evidence } from '../types.ts';
import { en } from './en.ts';
import { LOCALE, type UiLang } from './lang.ts';
import { ru, type Dictionary } from './ru.ts';

export type { Dictionary } from './ru.ts';
export * from './lang.ts';

const DICTIONARIES: Record<UiLang, Dictionary> = { ru, en };

export const dict = (lang: UiLang): Dictionary => DICTIONARIES[lang];

export function evidenceText(evidence: Evidence, lang: UiLang): string {
  const texts = dict(lang).evidence as Record<string, (e: Evidence) => string>;
  return texts[evidence.code]?.(evidence) ?? evidence.code;
}

/** ГГГГ-ММ-ДД (или полная отметка времени) в привычном для языка виде. */
export function formatDate(value: string, lang: UiLang): string {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString(LOCALE[lang], {
    day: '2-digit', month: lang === 'ru' ? '2-digit' : 'short', year: 'numeric',
  });
}

export const formatDateTime = (value: string | number, lang: UiLang) =>
  new Date(value).toLocaleString(LOCALE[lang], { dateStyle: 'short', timeStyle: 'short' });
