import { NextResponse } from 'next/server';
import { config } from '@/lib/config.ts';
import { mapArea, searchBody } from '@/lib/search/request.ts';
import { isAreaTooLarge } from '@/lib/search/service.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';

export const POST = route(
  { body: searchBody },
  (body, _request, { t }) => {
    const { repo, search } = app();
    const area = 'bbox' in body ? mapArea(body.bbox) : repo.getArea(body.areaId);
    if (!area) return fail(404, t.search.nothing);
    try {
      return NextResponse.json(search.snapshot(search.start(area, body.force)));
    } catch (error) {
      if (isAreaTooLarge(error)) return fail(422, t.errors.areaTooLarge(error.km2, config().maxAreaKm2));
      throw error;
    }
  },
);
