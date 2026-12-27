import { NextResponse } from 'next/server';
import { config } from '@/lib/config.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { mapArea, searchBody } from '@/lib/search/request.ts';
import { AreaTooLarge } from '@/lib/search/service.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';
import { DEMO_AREAS, demoSearch } from '@/lib/sources/demo.ts';

export const POST = route(
  {
    body: searchBody,
    demo: (body) => {
      const area = 'bbox' in body ? mapArea(body.bbox) : DEMO_AREAS.find((a) => a.id === body.areaId);
      return area ? NextResponse.json(demoSearch(area)) : fail(404, ru.search.nothing);
    },
  },
  (body) => {
    const { repo, search } = app();
    const area = 'bbox' in body ? mapArea(body.bbox) : repo.getArea(body.areaId);
    if (!area) return fail(404, ru.search.nothing);
    try {
      return NextResponse.json(search.snapshot(search.start(area, body.force)));
    } catch (error) {
      if (error instanceof AreaTooLarge) return fail(422, ru.errors.areaTooLarge(error.km2, config().maxAreaKm2));
      throw error;
    }
  },
);
