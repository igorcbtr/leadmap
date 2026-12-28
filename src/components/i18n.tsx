'use client';

// Язык интерфейса в браузере. Начальное значение приходит с сервера, выбор запоминается в cookie.
import { config as zodConfig } from 'zod';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { dict, LANG_COOKIE, type Dictionary, type UiLang } from '@/lib/i18n/index.ts';

interface I18n {
  lang: UiLang;
  t: Dictionary;
  setLang: (lang: UiLang) => void;
}

const Context = createContext<I18n>({ lang: 'ru', t: dict('ru'), setLang: () => {} });

// Zod проверяет, можно ли собирать код из строки, а CSP это запрещает и считает нарушением.
zodConfig({ jitless: true });

export function LangProvider({ initial, children }: { initial: UiLang; children: React.ReactNode }) {
  const [lang, set] = useState(initial);
  const setLang = useCallback((next: UiLang) => {
    document.cookie = `${LANG_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.lang = next;
    document.title = `${dict(next).appName} — ${dict(next).tagline}`;
    set(next);
  }, []);
  const value = useMemo(() => ({ lang, t: dict(lang), setLang }), [lang, setLang]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useI18n = () => useContext(Context);

/** Кнопка показывает язык, на который переключит, и подписана на нём же. */
export function LangToggle() {
  const { t, setLang, lang } = useI18n();
  return (
    <button
      type="button"
      className="icon-button lang-toggle"
      lang={t.lang.hint}
      aria-label={`${t.lang.code}: ${t.lang.switchTo}`}
      title={t.lang.switchTo}
      onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}
    >
      {t.lang.code}
    </button>
  );
}
