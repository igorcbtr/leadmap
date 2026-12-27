import { NextResponse } from 'next/server';
import { ru } from '@/lib/i18n/ru.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';

const jobId = (request: Request) => new URL(request.url).pathname.split('/').pop()!;

export const GET = route({}, (_body, request) => {
  const since = Number(new URL(request.url).searchParams.get('since')) || 0;
  const snapshot = app().search.snapshot(jobId(request), since);
  return snapshot ? NextResponse.json(snapshot) : fail(404, ru.errors.generic);
});

export const DELETE = route({}, (_body, request) => NextResponse.json({ ok: app().search.cancel(jobId(request)) }));
