import { NextResponse } from 'next/server';
import { z } from 'zod';
import { demoRoute } from '@/lib/server/demo-route.ts';
import { demoGeocode } from '@/lib/sources/demo.ts';

export const POST = demoRoute(z.object({ query: z.string().trim().min(2).max(200) }), ({ query }) =>
  NextResponse.json({ areas: demoGeocode(query) }),
);
