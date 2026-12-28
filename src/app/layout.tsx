import type { Metadata, Viewport } from 'next';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import { LangProvider } from '@/components/i18n.tsx';
import { dict } from '@/lib/i18n/index.ts';
import { pageLang } from '@/lib/server/lang.ts';

export async function generateMetadata(): Promise<Metadata> {
  const t = dict(await pageLang());
  return { title: `${t.appName} — ${t.tagline}`, description: t.tagline, robots: { index: false } };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// Тема ставится до первой отрисовки, чтобы экран не мигал.
const themeScript = `try{var t=localStorage.getItem('leadmap.theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await pageLang();
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <LangProvider initial={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
