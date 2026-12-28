import { NextResponse } from 'next/server';
import { z } from 'zod';
import { patchClient } from '@/lib/crm/actions.ts';
import { readSettings } from '@/lib/crm/settings.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { LANGS } from '@/lib/outreach/types.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';
import { generateDraft } from '@/lib/site/generate.ts';

export const POST = route(
  { body: z.strictObject({ clientId: z.string().max(100), lang: z.enum(LANGS), ai: z.boolean() }) },
  async ({ clientId, lang, ai }) => {
    const { repo, writer } = app();
    const client = repo.getClient(clientId);
    if (!client) return fail(404, ru.crm.notFound);
    if (client.doNotContact) return fail(403, ru.texts.blocked);
    const { draft, notice } = await generateDraft(writer, {
      lead: client.lead, lang, settings: readSettings(repo), useAi: ai, template: client.draft?.template,
    });
    const next = patchClient(repo, clientId, { draft });
    return next ? NextResponse.json({ client: next, notice, ai: writer.status() }) : fail(404, ru.crm.notFound);
  },
);
