import { NextResponse } from 'next/server';
import { deleteClient, patchClient } from '@/lib/crm/actions.ts';
import { patchSchema } from '@/lib/crm/schema.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';

const clientId = (request: Request) => new URL(request.url).pathname.split('/').pop()!;

export const PATCH = route({ body: patchSchema }, (patch, request) => {
  const client = patchClient(app().repo, clientId(request), patch);
  return client ? NextResponse.json({ client }) : fail(404, ru.crm.notFound);
});

export const DELETE = route({}, (_body, request) => {
  const { repo, search } = app();
  if (!deleteClient(repo, clientId(request))) return fail(404, ru.crm.notFound);
  search.forget();
  return NextResponse.json({ ok: true });
});
