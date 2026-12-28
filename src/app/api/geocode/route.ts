import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isGeocoderUnavailable } from '@/lib/geocode/nominatim.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';
import { demoGeocode } from '@/lib/sources/demo.ts';

export const POST = route(
  {
    body: z.object({ query: z.string().trim().min(2).max(200) }),
    demo: ({ query }) => NextResponse.json({ areas: demoGeocode(query) }),
  },
  async ({ query }, _request, { lang, t }) => {
    try {
      return NextResponse.json({ areas: await app().geocoder.search(query, lang) });
    } catch (error) {
      if (isGeocoderUnavailable(error)) return fail(503, t.errors.geocoderBusy);
      throw error;
    }
  },
);
