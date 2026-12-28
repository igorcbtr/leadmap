import { redirect } from 'next/navigation';
import AuthForm from '@/components/AuthForm.tsx';
import { config } from '@/lib/config.ts';
import { dict } from '@/lib/i18n/index.ts';
import { pageLang } from '@/lib/server/lang.ts';
import { app } from '@/lib/server/app.ts';
import { hasPassword } from '@/lib/server/auth.ts';
import { pageAccess } from '@/lib/server/session.ts';

export const dynamic = 'force-dynamic';

export default async function Page() {
  if (config().demo) redirect('/');
  const { local, signedIn } = await pageAccess();
  if (!local) return <main className="auth">{dict(await pageLang()).auth.onlyLocal}</main>;
  if (signedIn) redirect('/');
  if (hasPassword(app().repo) === false) redirect('/setup');
  return <AuthForm setup={false} />;
}
