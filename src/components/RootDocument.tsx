import 'maplibre-gl/dist/maplibre-gl.css';
import '@/app/globals.css';
import { LangProvider } from '@/components/i18n.tsx';
import type { UiLang } from '@/lib/i18n/index.ts';

// Тема ставится до первой отрисовки, чтобы экран не мигал.
const themeScript = `try{var t=localStorage.getItem('leadmap.theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}`;

/** Общий каркас обеих сборок. */
export function RootDocument({ lang, children }: { lang: UiLang; children: React.ReactNode }) {
  return (
    <html lang={lang} suppressHydrationWarning>
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <LangProvider initial={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
