import { dict, isUiLang } from '@/lib/i18n/index.ts';

/** Язык страницы: его ставит сервер и меняет переключатель. */
const errors = () => dict(isUiLang(document.documentElement.lang) ? document.documentElement.lang : 'ru').errors;

export async function api<T>(url: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Error(errors().network);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- нужна полная перезагрузка
  if (response.status === 401 && !url.startsWith('/api/auth/')) window.location.assign('/login');
  if (!response.ok || !data) throw new Error(data?.error ?? errors().generic);
  return data;
}
