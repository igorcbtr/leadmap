import type { Metadata, Viewport } from 'next';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import { ru } from '@/lib/i18n/ru.ts';

export const metadata: Metadata = { title: `${ru.appName} — ${ru.tagline}`, description: ru.tagline, robots: { index: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// Тема ставится до первой отрисовки, чтобы экран не мигал.
const themeScript = `try{var t=localStorage.getItem('leadmap.theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
