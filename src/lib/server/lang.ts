// Язык запроса: тот же выбор, что видит браузер.
import { cookies, headers } from 'next/headers';
import { config } from '../config.ts';
import { cookieValue, LANG_COOKIE, resolveLang, type UiLang } from '../i18n/index.ts';

export const requestLang = (request: Request): UiLang =>
  resolveLang(cookieValue(request.headers.get('cookie'), LANG_COOKIE), request.headers.get('accept-language'), config().demo);

export async function pageLang(): Promise<UiLang> {
  return resolveLang((await cookies()).get(LANG_COOKIE)?.value, (await headers()).get('accept-language'), config().demo);
}
