import { toCsv } from '@/lib/crm/csv.ts';
import { localDate } from '@/lib/crm/model.ts';
import { app } from '@/lib/server/app.ts';
import { route } from '@/lib/server/http.ts';

export const GET = route(
  {},
  (_body, _request, { lang }) =>
    new Response(toCsv(app().repo.clients(), lang), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="leadmap-clients-${localDate(new Date())}.csv"`,
        'Cache-Control': 'no-store',
      },
    }),
);
