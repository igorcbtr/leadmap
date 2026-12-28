// Язык интерфейса. Выбор пользователя лежит в cookie: его видят и сервер, и браузер.
export const UI_LANGS = ['ru', 'en'] as const;
export type UiLang = (typeof UI_LANGS)[number];

export const LANG_COOKIE = 'leadmap_lang';
export const LOCALE: Record<UiLang, string> = { ru: 'ru-RU', en: 'en-GB' };

export const isUiLang = (value: unknown): value is UiLang => UI_LANGS.includes(value as UiLang);

/**
 * Что выбрано явно, то и действует. Иначе личный режим по-русски, а демо по языку браузера:
 * русский, если он среди языков браузера стоит раньше английского, иначе английский.
 */
export function resolveLang(chosen: string | undefined, acceptLanguage: string | null, demo: boolean): UiLang {
  if (isUiLang(chosen)) return chosen;
  if (!demo) return 'ru';
  const preferred = (acceptLanguage ?? '')
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = Number(params.find((p) => p.trim().startsWith('q='))?.split('=')[1] ?? 1);
      return { lang: tag.slice(0, 2).toLowerCase(), q };
    })
    .filter((p) => isUiLang(p.lang) && p.q > 0)
    .sort((a, b) => b.q - a.q);
  return (preferred[0]?.lang as UiLang | undefined) ?? 'en';
}

export const cookieValue = (header: string | null, name: string) =>
  header?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
