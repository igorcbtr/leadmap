import { rmSync } from 'node:fs';
import { NextResponse } from 'next/server';
import { deleteClient, patchClient } from '@/lib/crm/actions.ts';
import { patchSchema } from '@/lib/crm/schema.ts';
import { app } from '@/lib/server/app.ts';
import { restoreCopy } from '@/lib/server/restore-copy.ts';
import { fail, route } from '@/lib/server/http.ts';

const clientId = (request: Request) => new URL(request.url).pathname.split('/').pop()!;

export const PATCH = route({ body: patchSchema }, (patch, request, { t }) => {
  const client = patchClient(app().repo, clientId(request), patch);
  return client ? NextResponse.json({ client }) : fail(404, t.crm.notFound);
});

export const DELETE = route({}, (_body, request, { t }) => {
  const { repo, search } = app();
  if (!deleteClient(repo, clientId(request))) return fail(404, t.crm.notFound);
  // В копии, сделанной перед восстановлением, этот клиент тоже не должен остаться.
  rmSync(restoreCopy(), { force: true });
  search.forget();
  return NextResponse.json({ ok: true });
});
