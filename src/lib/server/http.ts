// Общая обёртка API: кто может вызвать, разбор тела, ошибки без подробностей наружу.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { config } from '../config.ts';
import { cookieValue, dict, type Dictionary, type UiLang } from '../i18n/index.ts';
import { requestLang } from './lang.ts';
import { isLocalRequest, isSameOrigin, isSessionValid } from './auth.ts';
import { SESSION_COOKIE } from './session.ts';
import { app } from './app.ts';

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** Отказ, когда клиента не стало или он отмечен «не связываться». */
export const refuse = ({ error }: { error: 'notFound' | 'blocked' }, t: Dictionary) =>
  error === 'notFound' ? fail(404, t.crm.notFound) : fail(403, t.texts.blocked);

/** Третий аргумент обработчика: язык того, кто спрашивает. */
export interface RequestContext {
  lang: UiLang;
  t: Dictionary;
}

export interface RouteOptions<S extends z.ZodType> {
  body?: S;
  /** public: доступно без входа (первый пароль и вход). */
  access?: 'session' | 'public';
  /** Что отвечать в демо. Без этого маршрут в демо закрыт. */
  demo?: (body: z.infer<S>, request: Request, context: RequestContext) => Response | Promise<Response>;
}

export function route<S extends z.ZodType>(
  options: RouteOptions<S>,
  handler: (body: z.infer<S>, request: Request, context: RequestContext) => Response | Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    const lang = requestLang(request);
    const t = dict(lang);
    try {
      const { demo } = config();
      const mutating = request.method !== 'GET';
      if (demo && !options.demo) return fail(403, t.errors.demoReadonly);
      if (!demo) {
        if (!isLocalRequest(request.headers)) return fail(403, t.auth.onlyLocal);
        if (mutating && !isSameOrigin(request.headers)) return fail(403, t.errors.generic);
        if (options.access !== 'public' && !isSessionValid(app().repo, cookieValue(request.headers.get('cookie'), SESSION_COOKIE))) {
          return fail(401, t.errors.unauthorized);
        }
      }
      let body = undefined as z.infer<S>;
      if (options.body) {
        const parsed = options.body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return fail(400, t.errors.generic);
        body = parsed.data;
      }
      return await (demo ? options.demo!(body, request, { lang, t }) : handler(body, request, { lang, t }));
    } catch (error) {
      console.error(error);
      return fail(500, t.errors.generic);
    }
  };
}
