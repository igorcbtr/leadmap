import { NextResponse } from 'next/server';
import { z } from 'zod';
import { saveNewDraft } from '@/lib/outreach/save.ts';
import { LANGS } from '@/lib/outreach/types.ts';
import { app } from '@/lib/server/app.ts';
import { refuse, route } from '@/lib/server/http.ts';

export const POST = route(
  { body: z.strictObject({ clientId: z.string().max(100), lang: z.enum(LANGS), ai: z.boolean() }) },
  async ({ clientId, lang, ai }, _request, { lang: ui, t }) => {
    const { repo, writer } = app();
    const result = await saveNewDraft(repo, writer, { clientId, lang, useAi: ai, ui });
    return 'error' in result ? refuse(result, t) : NextResponse.json({ ...result, ai: writer.status() });
  },
);
