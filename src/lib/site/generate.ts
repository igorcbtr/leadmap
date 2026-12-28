// Черновик сайта: тексты от Gemini, если они проходят проверку, иначе заготовки.
import { dict } from '../i18n/index.ts';
import type { UiLang } from '../i18n/lang.ts';
import type { Writer } from '../outreach/gemini.ts';
import { isUnsafe, sitePrompt } from '../outreach/prompt.ts';
import type { Lang, Settings } from '../outreach/types.ts';
import type { Lead } from '../types.ts';
import { templateDraft } from './content.ts';
import { siteContent, type SiteDraft, type SiteTemplate } from './schema.ts';

export async function generateDraft(
  writer: Writer,
  { lead, lang, settings, useAi, template, ui }: { lead: Lead; lang: Lang; settings: Settings; useAi: boolean; template?: SiteTemplate; ui: UiLang },
): Promise<{ draft: SiteDraft; notice?: string }> {
  const fallback = templateDraft(lead, lang, template);
  if (!useAi) return { draft: fallback };
  const result = await writer.write(sitePrompt(lead, lang), siteContent, settings.aiLimitUsd);
  if (!result.ok) return { draft: fallback, notice: dict(ui).texts.failure[result.reason] };
  const c = result.data;
  if (isUnsafe([c.headline, c.subheadline, c.about, c.cta, ...c.services.flatMap((s) => [s.title, s.text])], true)) {
    return { draft: fallback, notice: dict(ui).texts.failure.invalid };
  }
  return { draft: { ...c, template: fallback.template, lang, source: 'gemini' } };
}
