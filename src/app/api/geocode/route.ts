import { NextResponse } from 'next/server';
import { z } from 'zod';
import { GeocoderUnavailable } from '@/lib/geocode/nominatim.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { app } from '@/lib/server/app.ts';
import { fail, route } from '@/lib/server/http.ts';
import { demoGeocode } from '@/lib/sources/demo.ts';

export const POST = route(
  {
    body: z.object({ query: z.string().trim().min(2).max(200) }),
    demo: ({ query }) => NextResponse.json({ areas: demoGeocode(query) }),
  },
  async ({ query }) => {
    try {
      return NextResponse.json({ areas: await app().geocoder.search(query) });
    } catch (error) {
      if (error instanceof GeocoderUnavailable) return fail(503, ru.errors.geocoderBusy);
      throw error;
    }
  },
);
