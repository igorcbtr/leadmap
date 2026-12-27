import { ru } from '@/lib/i18n/ru.ts';

export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#0f766e" />
        <path d="M16 6a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.800a2.800 2.800 0 1 1 0-5.600 2.800 2.800 0 0 1 0 5.600Z" fill="#fff" />
      </svg>
      <span>{ru.appName}</span>
    </span>
  );
}
