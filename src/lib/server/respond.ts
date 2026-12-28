// Ответы API, нужные обеим сборкам.
import { NextResponse } from 'next/server';
import type { Dictionary, UiLang } from '../i18n/index.ts';

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** Третий аргумент обработчика: язык того, кто спрашивает. */
export interface RequestContext {
  lang: UiLang;
  t: Dictionary;
}
