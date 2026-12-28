import { writeFileSync } from 'node:fs';
import { NextResponse } from 'next/server';
import { BACKUP_MAX_BYTES, backupSchema, buildBackup, restoreBackup } from '@/lib/crm/backup.ts';
import { localDate } from '@/lib/crm/model.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';
import { restoreCopy } from '@/lib/server/restore-copy.ts';

export const GET = route(
  {},
  () =>
    new Response(JSON.stringify(buildBackup(app().repo)), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="leadmap-backup-${localDate(new Date())}.json"`,
        'Cache-Control': 'no-store',
      },
    }),
);

export const POST = route({}, async (_body, request, { t }) => {
  if (Number(request.headers.get('content-length')) > BACKUP_MAX_BYTES) return fail(413, t.backup.tooBig);
  const text = await request.text();
  if (Buffer.byteLength(text) > BACKUP_MAX_BYTES) return fail(413, t.backup.tooBig);
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Не JSON: отклоняется ниже той же проверкой.
  }
  // Сначала проверяется весь файл. База не меняется, пока он не признан годным.
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) return fail(400, t.backup.bad);
  const { repo, search } = app();
  writeFileSync(restoreCopy(), JSON.stringify(buildBackup(repo)), { mode: 0o600 });
  const result = restoreBackup(repo, parsed.data);
  search.forget();
  return NextResponse.json(result);
});
