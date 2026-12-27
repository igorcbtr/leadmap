import { NextResponse } from 'next/server';
import { app } from '@/lib/server/app.ts';
import { endSession } from '@/lib/server/auth.ts';
import { route } from '@/lib/server/http.ts';
import { currentToken, SESSION_COOKIE } from '@/lib/server/session.ts';

export const POST = route({}, async () => {
  const token = await currentToken();
  if (token) endSession(app().repo, token);
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
});
