import type { Viewport } from 'next';
import { RootDocument } from '@/components/RootDocument.tsx';
import { pageMetadata } from '@/lib/i18n/metadata.ts';
import { pageLang } from '@/lib/server/lang.ts';

export const generateMetadata = async () => pageMetadata(await pageLang(false));
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return <RootDocument lang={await pageLang(false)}>{children}</RootDocument>;
}
