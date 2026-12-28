'use client';

import { useRef, useState } from 'react';
import { formatDate } from '@/lib/i18n/index.ts';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import type { Crm } from './useCrm.ts';

interface Chosen {
  content: unknown;
  clients: number;
  createdAt: string;
}

/** Только личный режим: скачать копию и восстановить из неё после подтверждения. */
export function Backup({ crm }: { crm: Crm }) {
  const { t, lang } = useI18n();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function clear() {
    setChosen(null);
    if (input.current) input.current.value = '';
  }

  async function choose(file: File | undefined) {
    setMessage('');
    setError('');
    setChosen(null);
    if (!file) return;
    // Здесь только то, что нужно для вопроса. Полную проверку делает сервер.
    try {
      const content = JSON.parse(await file.text()) as { format?: unknown; clients?: unknown; createdAt?: unknown };
      if (content.format !== 'leadmap-backup' || !Array.isArray(content.clients) || typeof content.createdAt !== 'string') throw new Error();
      setChosen({ content, clients: content.clients.length, createdAt: content.createdAt });
    } catch {
      setError(t.backup.bad);
    }
  }

  async function restore() {
    if (!chosen) return;
    setBusy(true);
    try {
      const result = await api<{ clients: number; skipped: number }>('/api/backup', { body: chosen.content });
      setMessage([t.backup.done(result.clients), result.skipped ? t.backup.skipped(result.skipped) : ''].filter(Boolean).join(' '));
      await crm.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      clear();
      setBusy(false);
    }
  }

  return (
    <details className="profile">
      <summary>{t.backup.title}</summary>
      <div className="backup">
        <p className="muted small">{t.backup.hint}</p>
        <div className="actions">
          <a className="button" href="/api/backup" download>
            {t.backup.download}
          </a>
        </div>
        <label className="field">
          {t.backup.restore}
          <input ref={input} type="file" accept=".json,application/json" aria-label={t.backup.file} onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        {chosen && (
          <div role="group" aria-label={t.backup.restore}>
            <p>{t.backup.confirm(chosen.clients, crm.clients.length, formatDate(chosen.createdAt.slice(0, 10), lang))}</p>
            <div className="actions">
              <button type="button" className="primary" disabled={busy} onClick={restore}>
                {t.backup.yes}
              </button>
              <button type="button" disabled={busy} onClick={clear}>
                {t.backup.no}
              </button>
            </div>
          </div>
        )}
        <p className="error" role="alert">
          {error}
        </p>
        <p role="status" className="small">
          {message}
        </p>
      </div>
    </details>
  );
}
