// Черновик сайта это только данные по схеме. Разметку делает приложение, и ничего из текста не становится кодом.
import { z } from 'zod';
import { LANGS } from '../outreach/types.ts';

export const SITE_TEMPLATES = ['classic', 'split', 'bold'] as const;
export type SiteTemplate = (typeof SITE_TEMPLATES)[number];

const text = (max: number) => z.string().trim().max(max);
const required = (max: number) => text(max).min(1);

/** То, что пишет ИИ или шаблон. Контакты сюда не входят: их подставляет приложение из карточки. */
export const siteContent = z.object({
  headline: required(90),
  subheadline: text(200),
  about: text(900),
  services: z.array(z.object({ title: required(60), text: text(240) })).max(6),
  cta: required(40),
});
export type SiteContent = z.infer<typeof siteContent>;

export const siteDraft = siteContent.extend({
  template: z.enum(SITE_TEMPLATES),
  lang: z.enum(LANGS),
  source: z.enum(['template', 'gemini']),
});
export type SiteDraft = z.infer<typeof siteDraft>;
