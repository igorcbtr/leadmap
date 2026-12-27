import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ru } from '@/lib/i18n/ru.ts';
import { app } from '@/lib/server/app.ts';
import { createSession, hasPassword, MIN_PASSWORD, setupPassword } from '@/lib/server/auth.ts';
import { fail, route } from '@/lib/server/http.ts';
import { withSession } from '@/lib/server/cookie.ts';

export const POST = route(
  { access: 'public', body: z.object({ password: z.string().max(200) }) },
  async ({ password }) => {
    const { repo } = app();
    if (password.length < MIN_PASSWORD) return fail(400, ru.auth.short);
    // Задать пароль можно ровно один раз.
    if (hasPassword(repo) || !(await setupPassword(repo, password))) return fail(409, ru.errors.generic);
    return withSession(NextResponse.json({ ok: true }), createSession(repo));
  },
);
