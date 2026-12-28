'use client';

import Link from 'next/link';
import { SOURCES } from '@/lib/sources/attribution.ts';
import { useI18n } from './i18n.tsx';

export function Attribution() {
  const { t } = useI18n();
  return (
    <footer className="attribution">
      <span>{t.attribution.label}:</span>
      {SOURCES.map((source) => (
        <a key={source.name} href={source.url} target="_blank" rel="noopener noreferrer">
          {source.name}
        </a>
      ))}
      <Link href="/about">{t.attribution.about}</Link>
    </footer>
  );
}
