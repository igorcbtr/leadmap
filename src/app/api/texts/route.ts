import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readSettings } from '@/lib/crm/settings.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { generateText } from '@/lib/outreach/generate.ts';
import { LANGS, TEXT_KINDS } from '@/lib/outreach/types.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';

export const POST = route(
  { body: z.strictObject({ clientId: z.string().max(100), kind: z.enum(TEXT_KINDS), lang: z.enum(LANGS), ai: z.boolean() }) },
  async ({ clientId, kind, lang, ai }) => {
    const { repo, writer } = app();
    const client = repo.getClient(clientId);
    if (!client) return fail(404, ru.crm.notFound);
    if (client.doNotContact) return fail(403, ru.texts.blocked);
    const text = await generateText(writer, { lead: client.lead, kind, lang, settings: readSettings(repo), useAi: ai });
    return NextResponse.json({ text, ai: writer.status() });
  },
);
