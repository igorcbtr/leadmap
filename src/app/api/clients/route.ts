import { NextResponse } from 'next/server';
import { z } from 'zod';
import { saveClient } from '@/lib/crm/actions.ts';
import { readSettings } from '@/lib/crm/settings.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';

export const GET = route({}, () => {
  const { repo, writer } = app();
  return NextResponse.json({ clients: repo.clients(), settings: readSettings(repo), ai: writer.status() });
});

export const POST = route({ body: z.strictObject({ placeId: z.string().max(100) }) }, ({ placeId }) => {
  const client = saveClient(app().repo, placeId);
  return client ? NextResponse.json({ client }) : fail(404, ru.crm.cannotSave);
});
