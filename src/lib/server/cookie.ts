import type { NextResponse } from 'next/server';
import { SESSION_DAYS } from './auth.ts';
import { SESSION_COOKIE } from './session.ts';

/** Без Secure: личный режим открывается по http://127.0.0.1. */
export function withSession(response: NextResponse, token: string): NextResponse {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  });
  return response;
}
