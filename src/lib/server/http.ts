// Общая обёртка API: кто может вызвать, разбор тела, ошибки без подробностей наружу.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { config } from '../config.ts';
import { ru } from '../i18n/ru.ts';
import { isLocalRequest, isSameOrigin, isSessionValid } from './auth.ts';
import { SESSION_COOKIE } from './session.ts';
import { app } from './app.ts';

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** Отказ, когда клиента не стало или он отмечен «не связываться». */
export const refuse = ({ error }: { error: 'notFound' | 'blocked' }) =>
  error === 'notFound' ? fail(404, ru.crm.notFound) : fail(403, ru.texts.blocked);

const cookieValue = (request: Request, name: string) =>
  request.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

export interface RouteOptions<S extends z.ZodType> {
  body?: S;
  /** public: доступно без входа (первый пароль и вход). */
  access?: 'session' | 'public';
  /** Что отвечать в демо. Без этого маршрут в демо закрыт. */
  demo?: (body: z.infer<S>, request: Request) => Response | Promise<Response>;
}

export function route<S extends z.ZodType>(
  options: RouteOptions<S>,
  handler: (body: z.infer<S>, request: Request) => Response | Promise<Response>,
) {
  return async (request: Request): Promise<Response> => {
    try {
      const { demo } = config();
      const mutating = request.method !== 'GET';
      if (demo && !options.demo) return fail(403, ru.errors.demoReadonly);
      if (!demo) {
        if (!isLocalRequest(request.headers)) return fail(403, ru.auth.onlyLocal);
        if (mutating && !isSameOrigin(request.headers)) return fail(403, ru.errors.generic);
        if (options.access !== 'public' && !isSessionValid(app().repo, cookieValue(request, SESSION_COOKIE))) {
          return fail(401, ru.errors.unauthorized);
        }
      }
      let body = undefined as z.infer<S>;
      if (options.body) {
        const parsed = options.body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return fail(400, ru.errors.generic);
        body = parsed.data;
      }
      return await (demo ? options.demo!(body, request) : handler(body, request));
    } catch (error) {
      console.error(error);
      return fail(500, ru.errors.generic);
    }
  };
}
