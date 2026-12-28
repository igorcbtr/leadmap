// Маршруты демо: ни базы, ни внешних запросов, ни входа.
import type { z } from 'zod';
import { dict } from '../i18n/index.ts';
import { requestLang } from './lang.ts';
import { fail, type RequestContext } from './respond.ts';

export function demoRoute<S extends z.ZodType>(body: S, handler: (body: z.infer<S>, context: RequestContext) => Response) {
  return async (request: Request): Promise<Response> => {
    const lang = requestLang(request, true);
    const t = dict(lang);
    const parsed = body.safeParse(await request.json().catch(() => null));
    return parsed.success ? handler(parsed.data, { lang, t }) : fail(400, t.errors.generic);
  };
}

/** Всё, что меняет данные или ходит к чужим службам. */
export const readonly = (request: Request) => fail(403, dict(requestLang(request, true)).errors.demoReadonly);
