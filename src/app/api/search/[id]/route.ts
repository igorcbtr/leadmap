import { NextResponse } from 'next/server';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';

const jobId = (request: Request) => new URL(request.url).pathname.split('/').pop()!;

export const GET = route({}, (_body, request, { t }) => {
  const since = Number(new URL(request.url).searchParams.get('since')) || 0;
  const snapshot = app().search.snapshot(jobId(request), since);
  return snapshot ? NextResponse.json(snapshot) : fail(404, t.errors.generic);
});

export const DELETE = route({}, (_body, request) => NextResponse.json({ ok: app().search.cancel(jobId(request)) }));
