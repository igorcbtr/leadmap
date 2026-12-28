import type { Metadata } from 'next';
import { dict } from './index.ts';
import type { UiLang } from './lang.ts';

export function pageMetadata(lang: UiLang): Metadata {
  const t = dict(lang);
  return { title: `${t.appName} — ${t.tagline}`, description: t.tagline, robots: { index: false } };
}
