import { redirect } from 'next/navigation';
import App from '@/components/App.tsx';
import { config } from '@/lib/config.ts';
import { dict } from '@/lib/i18n/index.ts';
import { pageLang } from '@/lib/server/lang.ts';
import { app } from '@/lib/server/app.ts';
import { hasPassword } from '@/lib/server/auth.ts';
import { pageAccess } from '@/lib/server/session.ts';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const cfg = config();
  if (!cfg.demo) {
    const { local, signedIn } = await pageAccess();
    if (!local) return <main className="auth">{dict(await pageLang()).auth.onlyLocal}</main>;
    if (!hasPassword(app().repo)) redirect('/setup');
    if (!signedIn) redirect('/login');
  }
  return <App demo={cfg.demo} mapStyle={cfg.mapStyle} mapStyleDark={cfg.mapStyleDark} />;
}
