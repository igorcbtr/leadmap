import { cookies, headers } from 'next/headers';
import { app } from './app.ts';
import { isLocalRequest, isSessionValid } from './auth.ts';

export const SESSION_COOKIE = 'leadmap_session';

export async function currentToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Для страниц личного режима. */
export async function pageAccess(): Promise<{ local: boolean; signedIn: boolean }> {
  const local = isLocalRequest(await headers());
  return { local, signedIn: local && isSessionValid(app().repo, await currentToken()) };
}
