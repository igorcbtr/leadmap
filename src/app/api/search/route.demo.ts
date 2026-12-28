import { NextResponse } from 'next/server';
import { mapArea, searchBody } from '@/lib/search/request.ts';
import { demoRoute } from '@/lib/server/demo-route.ts';
import { fail } from '@/lib/server/respond.ts';
import { DEMO_AREAS, demoSearch } from '@/lib/sources/demo.ts';

export const POST = demoRoute(searchBody, (body, { t }) => {
  const area = 'bbox' in body ? mapArea(body.bbox) : DEMO_AREAS.find((a) => a.id === body.areaId);
  return area ? NextResponse.json(demoSearch(area)) : fail(404, t.search.nothing);
});
