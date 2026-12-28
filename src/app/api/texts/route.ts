import { NextResponse } from 'next/server';
import { z } from 'zod';
import { saveNewText } from '@/lib/outreach/save.ts';
import { LANGS, TEXT_KINDS } from '@/lib/outreach/types.ts';
import { app } from '@/lib/server/app.ts';
import { refuse, route } from '@/lib/server/http.ts';

export const POST = route(
  { body: z.strictObject({ clientId: z.string().max(100), kind: z.enum(TEXT_KINDS), lang: z.enum(LANGS), ai: z.boolean() }) },
  async ({ clientId, kind, lang, ai }, _request, { lang: ui, t }) => {
    const { repo, writer } = app();
    const result = await saveNewText(repo, writer, { clientId, kind, lang, useAi: ai, ui });
    return 'error' in result ? refuse(result, t) : NextResponse.json({ ...result, ai: writer.status() });
  },
);
