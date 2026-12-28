// Язык запроса: тот же выбор, что видит браузер. demo решает, смотреть ли на язык браузера.
import { cookies, headers } from 'next/headers';
import { cookieValue, LANG_COOKIE, resolveLang, type UiLang } from '../i18n/index.ts';

export const requestLang = (request: Request, demo: boolean): UiLang =>
  resolveLang(cookieValue(request.headers.get('cookie'), LANG_COOKIE), request.headers.get('accept-language'), demo);

export async function pageLang(demo: boolean): Promise<UiLang> {
  return resolveLang((await cookies()).get(LANG_COOKIE)?.value, (await headers()).get('accept-language'), demo);
}
