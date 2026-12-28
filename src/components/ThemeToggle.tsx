'use client';

import { useI18n } from './i18n.tsx';
import { setTheme, useTheme } from './theme.ts';

export function ThemeToggle() {
  const { t } = useI18n();
  const dark = useTheme() === 'dark';
  const label = dark ? t.theme.toLight : t.theme.toDark;
  return (
    <button type="button" className="icon-button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
          </>
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        )}
      </svg>
    </button>
  );
}
