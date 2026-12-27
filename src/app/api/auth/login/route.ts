import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ru } from '@/lib/i18n/ru.ts';
import { app } from '@/lib/server/app.ts';
import { createSession, login } from '@/lib/server/auth.ts';
import { withSession } from '@/lib/server/cookie.ts';
import { fail, route } from '@/lib/server/http.ts';

export const POST = route(
  { access: 'public', body: z.object({ password: z.string().max(200) }) },
  async ({ password }) => {
    const { repo } = app();
    const result = await login(repo, password);
    if (!result.ok) {
      return result.lockedMinutes ? fail(429, ru.auth.locked(result.lockedMinutes)) : fail(401, ru.auth.wrong);
    }
    return withSession(NextResponse.json({ ok: true }), createSession(repo));
  },
);
