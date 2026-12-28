import { NextResponse } from 'next/server';
import { z } from 'zod';
import { refreshClientLeads } from '@/lib/crm/actions.ts';
import { evaluate } from '@/lib/leads/evaluate.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';
import { normalizeUrl } from '@/lib/website/urls.ts';

export const POST = route(
  {
    body: z.object({
      id: z.string().max(100),
      mark: z.enum(['no_site', 'has_site', 'closed']).nullable(),
      url: z.string().max(300).optional(),
    }),
  },
  ({ id, mark, url }, _request, { t }) => {
    const { repo, search } = app();
    const stored = repo.getPlace(id);
    if (!stored) return fail(404, t.errors.generic);
    const siteUrl = mark === 'has_site' && url ? normalizeUrl(url) : null;
    repo.setMark(id, mark, siteUrl);
    // Отметка могла стоять на идентификаторе объединённого дубля: снимаем и там.
    if (!mark) for (const alias of stored.place.aliases) repo.setMark(alias, null, null);
    const lead = evaluate(stored.place, repo.history(), new Set(), stored.isChain);
    refreshClientLeads(repo, [lead]);
    search.update([lead]);
    return NextResponse.json({ lead });
  },
);
