import { NextResponse } from 'next/server';
import { z } from 'zod';
import { refreshClientLeads } from '@/lib/crm/actions.ts';
import { evaluate } from '@/lib/leads/evaluate.ts';
import { siteTargets } from '@/lib/website/classify.ts';
import { app } from '@/lib/server/app.ts';
import { route } from '@/lib/server/http.ts';
import { CHECK_LIMIT } from '@/lib/limits.ts';

const WORKERS = 4;

export const POST = route(
  { body: z.object({ ids: z.array(z.string().max(100)).min(1).max(CHECK_LIMIT) }) },
  async ({ ids }) => {
    const { repo, prober, search } = app();
    // Адреса берутся только из сохранённых записей: проверить произвольный URL этим маршрутом нельзя.
    const stored = ids.map((id) => repo.getPlace(id)).filter((p) => p !== null);
    const queue = stored.filter(({ place }) => {
      const targets = siteTargets(place);
      return targets.own.length || targets.emailDomains.length || targets.nameDomains.length;
    });
    const checked = queue.length;
    await Promise.all(
      Array.from({ length: WORKERS }, async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          for (const check of await prober.probePlace(item.place)) repo.addCheck(item.place.id, check);
        }
      }),
    );
    const history = repo.history();
    const leads = stored.map(({ place, isChain }) => evaluate(place, history, new Set(), isChain));
    refreshClientLeads(repo, leads);
    search.update(leads);
    return NextResponse.json({ leads, checked });
  },
);
