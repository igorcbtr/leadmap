import { NextResponse } from 'next/server';
import { settingsSchema } from '@/lib/crm/schema.ts';
import { writeSettings } from '@/lib/crm/settings.ts';
import { app } from '@/lib/server/app.ts';
import { route } from '@/lib/server/http.ts';

export const PUT = route({ body: settingsSchema }, (settings) => {
  writeSettings(app().repo, settings);
  return NextResponse.json({ settings });
});
