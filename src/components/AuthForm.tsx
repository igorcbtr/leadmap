'use client';

import { useState } from 'react';
import { LangToggle, useI18n } from './i18n.tsx';
import { api } from './api.ts';
import { Logo } from './Logo.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { useReady } from './useReady.ts';

export default function AuthForm({ setup }: { setup: boolean }) {
  const { t } = useI18n();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = useReady();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password'));
    if (setup && password.length < 8) return setError(t.auth.short);
    if (setup && password !== data.get('repeat')) return setError(t.auth.mismatch);
    setBusy(true);
    setError('');
    try {
      await api(setup ? '/api/auth/setup' : '/api/auth/login', { body: { password } });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- нужна полная перезагрузка
      window.location.assign('/');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-theme">
        <LangToggle />
        <ThemeToggle />
      </div>
      <form className="auth-card" method="post" onSubmit={submit} noValidate>
        <Logo />
        <h1>{setup ? t.auth.setupTitle : t.auth.loginTitle}</h1>
        {setup && <p className="muted">{t.auth.setupHint}</p>}
        <label>
          {t.auth.password}
          <input name="password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} required autoFocus />
        </label>
        {setup && (
          <label>
            {t.auth.repeat}
            <input name="repeat" type="password" autoComplete="new-password" required />
          </label>
        )}
        <p className="error" role="alert">
          {error}
        </p>
        <button className="primary" disabled={!ready || busy}>
          {setup ? t.auth.create : t.auth.enter}
        </button>
      </form>
    </main>
  );
}
