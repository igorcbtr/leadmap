import { describe, expect, it } from 'vitest';
import * as categoriesEn from '@/lib/i18n/categories.en.ts';
import * as categoriesRu from '@/lib/i18n/categories.ru.ts';
import { en } from '@/lib/i18n/en.ts';
import { cookieValue, formatDate, resolveLang } from '@/lib/i18n/index.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { categoryLabel } from '@/lib/leads/categories.ts';
import { RULES } from '@/lib/outreach/rules.ts';

/** Все строки словаря с путями; функции вызываются с пробными значениями. */
function strings(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value === 'function') {
    const sample = { at: '2026-01-02T00:00:00Z', code: 'x', params: { host: 'a.example', url: 'b.example', source: 's', hosts: 'h' } };
    const args = path.startsWith('.evidence.') ? [sample] : [2, 3, 'x'];
    return [[path, String((value as (...a: unknown[]) => unknown)(...args))]];
  }
  return Object.entries(value as object).flatMap(([key, item]) => strings(item, `${path}.${key}`));
}

/** Названия языков на самих языках и кнопка переключения: так и задумано. */
const OWN_SCRIPT = ['.texts.langs.ru', '.lang.switchTo'];

describe('два языка', () => {
  it('ключи словарей и категорий совпадают', () => {
    expect(strings(en).map(([path]) => path)).toEqual(strings(ru).map(([path]) => path));
    expect(Object.keys(categoriesEn.CATEGORY_LABELS).sort()).toEqual(Object.keys(categoriesRu.CATEGORY_LABELS).sort());
    expect(Object.keys(categoriesEn.CATEGORY_GROUPS).sort()).toEqual(Object.keys(categoriesRu.CATEGORY_GROUPS).sort());
  });

  it('в английских строках нет кириллицы и пустых значений', () => {
    const all = [...strings(en), ...strings(categoriesEn)];
    expect(all.filter(([path, text]) => /\p{Script=Cyrillic}/u.test(text) && !OWN_SCRIPT.includes(path))).toEqual([]);
    expect(all.filter(([, text]) => !text.trim())).toEqual([]);
  });

  it('у каждой страны из правил есть текст', () => {
    for (const rule of RULES) {
      expect(Object.keys(ru.rules)).toContain(rule.country);
    }
  });

  it('личный режим по умолчанию русский, демо по языку браузера, явный выбор главнее', () => {
    expect(resolveLang(undefined, 'en-US,en;q=0.9', false)).toBe('ru');
    expect(resolveLang('en', 'ru', false)).toBe('en');
    expect(resolveLang(undefined, 'en-US,en;q=0.9', true)).toBe('en');
    expect(resolveLang(undefined, 'ru-MD,ru;q=0.9,en;q=0.8', true)).toBe('ru');
    expect(resolveLang(undefined, 'ro-MD,en;q=0.5,ru;q=0.8', true)).toBe('ru');
    expect(resolveLang(undefined, 'de-DE', true)).toBe('en');
    expect(resolveLang(undefined, null, true)).toBe('en');
    expect(resolveLang('fr', 'ru', true)).toBe('ru');
    expect(cookieValue('a=1; leadmap_lang=en', 'leadmap_lang')).toBe('en');
  });

  it('категории и даты на языке интерфейса', () => {
    expect(categoryLabel('beauty_salon', null, null, 'en')).toBe('Beauty salon');
    expect(categoryLabel('very_new_thing', null, 'shopping', 'en')).toBe('Shops: very new thing');
    expect(categoryLabel(null, null, null, 'en')).toBe('Line of business not stated');
    expect(formatDate('2026-03-05', 'ru')).toBe('05.03.2026');
    expect(formatDate('2026-03-05T10:00:00Z', 'en')).toBe('05 Mar 2026');
  });
});
