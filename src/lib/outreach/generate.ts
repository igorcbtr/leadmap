// Текст для клиента: Gemini, если есть ключ и ответ годится, иначе шаблон с объяснением почему.
import { z } from 'zod';
import { dict } from '../i18n/index.ts';
import type { UiLang } from '../i18n/lang.ts';
import type { Lead } from '../types.ts';
import type { Writer } from './gemini.ts';
import { isUnsafe, textPrompt } from './prompt.ts';
import { signature, templateText } from './templates.ts';
import type { Lang, OutreachText, Settings, TextKind } from './types.ts';

const reply = z.object({ headline: z.string().trim().min(1).max(140), body: z.string().trim().min(1).max(3000) });

export async function generateText(
  writer: Writer,
  { lead, kind, lang, settings, useAi, ui }: { lead: Lead; kind: TextKind; lang: Lang; settings: Settings; useAi: boolean; ui: UiLang },
): Promise<OutreachText> {
  const fallback = templateText(lead, kind, lang, settings.sender);
  if (!useAi) return fallback;
  // Для бизнеса с сайтом просьбы модели не подходят: состояние сайта в Gemini не отправляется.
  if (lead.status === 'HAS_SITE') return { ...fallback, notice: dict(ui).texts.hasSite };
  const result = await writer.write(textPrompt(lead, kind, lang), reply, settings.aiLimitUsd);
  if (!result.ok) return { ...fallback, notice: dict(ui).texts.failure[result.reason] };
  const { headline, body } = result.data;
  if (isUnsafe([headline, body])) return { ...fallback, notice: dict(ui).texts.failure.invalid };
  // Подпись нужна только тому, что отправляют получателю.
  const signed = kind === 'message' || kind === 'reply' ? `${body}\n\n${signature(settings.sender, lang)}` : body;
  return { headline, body: signed, source: 'gemini' };
}
