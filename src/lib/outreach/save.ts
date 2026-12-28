// Новый текст или черновик у клиента на сервере. Пока Gemini отвечает, клиента могли изменить,
// поэтому после ответа он перечитывается, а чужие изменения не затираются.
import { patchClient } from '../crm/actions.ts';
import { textKey, type Client } from '../crm/model.ts';
import { readSettings } from '../crm/settings.ts';
import type { Repo } from '../db/repo.ts';
import { dict } from '../i18n/index.ts';
import type { UiLang } from '../i18n/lang.ts';
import { generateDraft } from '../site/generate.ts';
import type { Writer } from './gemini.ts';
import { generateText } from './generate.ts';
import type { Lang, OutreachText, TextKind } from './types.ts';

export type Refusal = { error: 'notFound' | 'blocked' };
export interface Saved {
  client: Client;
  notice?: string;
}

function reread(repo: Repo, id: string): Client | Refusal {
  const client = repo.getClient(id);
  if (!client) return { error: 'notFound' };
  return client.doNotContact ? { error: 'blocked' } : client;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function saveNewDraft(
  repo: Repo,
  writer: Writer,
  { clientId, lang, useAi, ui }: { clientId: string; lang: Lang; useAi: boolean; ui: UiLang },
): Promise<Saved | Refusal> {
  const before = reread(repo, clientId);
  if ('error' in before) return before;
  const { draft, notice } = await generateDraft(writer, {
    lead: before.lead, lang, settings: readSettings(repo), useAi, template: before.draft?.template, ui,
  });
  const now = reread(repo, clientId);
  if ('error' in now) return now;
  // Gemini не справился: готовый черновик остаётся как был, шаблон нужен только вместо пустоты.
  if (notice && now.draft) return { client: now, notice: dict(ui).texts.keptDraft(notice) };
  if (!same(now.draft, before.draft)) return { client: now, notice: dict(ui).site.changedMeanwhile };
  const client = patchClient(repo, clientId, { newDraft: draft });
  return client ? { client, notice: notice && dict(ui).texts.shownTemplate(notice) } : { error: 'notFound' };
}

export async function saveNewText(
  repo: Repo,
  writer: Writer,
  { clientId, kind, lang, useAi, ui }: { clientId: string; kind: TextKind; lang: Lang; useAi: boolean; ui: UiLang },
): Promise<(Saved & { text: OutreachText }) | Refusal> {
  const before = reread(repo, clientId);
  if ('error' in before) return before;
  const key = textKey({ kind, lang });
  const text = await generateText(writer, { lead: before.lead, kind, lang, settings: readSettings(repo), useAi, ui });
  const now = reread(repo, clientId);
  if ('error' in now) return now;
  const old = now.texts?.[key];
  const keep = (notice: string) => ({ client: now, notice, text: { headline: old!.headline, body: old!.body, source: old!.source } });
  if (old && useAi && text.source === 'template') return keep(dict(ui).texts.kept(text.notice ?? ''));
  if (old && !same(old, before.texts?.[key])) return keep(dict(ui).texts.changedMeanwhile);
  const client = patchClient(repo, clientId, { newText: { kind, lang, headline: text.headline, body: text.body, source: text.source } });
  const notice = useAi && text.notice ? dict(ui).texts.shownTemplate(text.notice) : text.notice;
  return client ? { client, notice, text } : { error: 'notFound' };
}
