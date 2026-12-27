import { z } from 'zod';
import { ru } from '../i18n/ru.ts';
import type { Area } from '../types.ts';

export const searchBody = z.union([
  z.object({ areaId: z.string().max(80), force: z.boolean().optional() }),
  z.object({
    bbox: z.tuple([z.number().min(-180).max(180), z.number().min(-85).max(85), z.number().min(-180).max(180), z.number().min(-85).max(85)])
      .refine(([w, s, e, n]) => w < e && s < n),
    force: z.boolean().optional(),
  }),
]);

export function mapArea(bbox: Area['bbox']): Area {
  return { id: 'bbox', name: ru.search.mapArea, kind: 'bbox', bbox, geometry: null };
}
