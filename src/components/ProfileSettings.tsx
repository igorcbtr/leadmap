'use client';

import { useState } from 'react';
import { settingsSchema } from '@/lib/crm/schema.ts';
import { useI18n } from './i18n.tsx';
import type { Crm } from './useCrm.ts';
import { useReady } from './useReady.ts';

export function ProfileSettings({ crm }: { crm: Crm }) {
  const { t } = useI18n();
  const [message, setMessage] = useState('');
  const ready = useReady();
  const { sender, aiLimitUsd } = crm.settings;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '');
    const parsed = settingsSchema.safeParse({
      sender: { name: value('name'), phone: value('phone'), email: value('email'), link: value('link') },
      aiLimitUsd: crm.demo ? aiLimitUsd : Number(value('limit')),
    });
    if (!parsed.success) return setMessage(t.crm.badProfile);
    try {
      await crm.saveSettings(parsed.data);
      setMessage(t.crm.savedNow);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  return (
    <details className="profile">
      <summary>{t.crm.profile}</summary>
      {/* key: поля перечитываются, когда настройки пришли с сервера. */}
      <form key={JSON.stringify(crm.settings)} method="post" onSubmit={submit} noValidate>
        <p className="muted small">{t.crm.profileHint}</p>
        <label className="field">
          {t.crm.senderName}
          <input name="name" defaultValue={sender.name} maxLength={80} autoComplete="name" />
        </label>
        <label className="field">
          {t.crm.senderPhone}
          <input name="phone" type="tel" defaultValue={sender.phone} maxLength={30} autoComplete="tel" />
        </label>
        <label className="field">
          {t.crm.senderEmail}
          <input name="email" type="email" defaultValue={sender.email} maxLength={120} autoComplete="email" />
        </label>
        <label className="field">
          {t.crm.senderLink}
          <input name="link" type="url" defaultValue={sender.link} maxLength={200} />
        </label>
        {!crm.demo && (
          <label className="field">
            {t.crm.aiLimit}
            <input name="limit" type="number" min={0} max={1000} step="0.5" defaultValue={aiLimitUsd} />
          </label>
        )}
        {!crm.demo && crm.ai && <p className="muted small">{t.crm.aiSpent(crm.ai.spentUsd.toFixed(4))}</p>}
        <div className="actions">
          <button className="primary" disabled={!ready}>{t.crm.saveProfile}</button>
          <span role="status" className="muted small">
            {message}
          </span>
        </div>
      </form>
    </details>
  );
}
