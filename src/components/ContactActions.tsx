'use client';

// Кнопки связи. Приложение ничего не отправляет само: только открывает почту или мессенджер.
import { useState } from 'react';
import { localDate, type Client, type Consent } from '@/lib/crm/model.ts';
import { useI18n } from './i18n.tsx';
import { formatDate } from '@/lib/i18n/index.ts';
import { channels, gate, type Channel } from '@/lib/outreach/channels.ts';
import { needsConsent, PLATFORM_NOTES, ruleFor } from '@/lib/outreach/rules.ts';
import type { Lead } from '@/lib/types.ts';

interface Props {
  lead: Lead;
  client: Client | null;
  demo: boolean;
  /** Записывает согласие; несохранённый бизнес при этом становится клиентом. */
  onConsent: (consent: Consent | null) => Promise<void>;
  /** Связь открыта без записанного согласия. */
  onOverride: (channel: string) => Promise<void>;
}

export function ContactActions({ lead, client, demo, onConsent, onOverride }: Props) {
  const { t, lang } = useI18n();
  const [asking, setAsking] = useState<Channel | null>(null);
  const [date, setDate] = useState(() => localDate(new Date()));
  const [how, setHow] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [message, setMessage] = useState('');
  const rule = ruleFor(lead.address.country);
  const list = channels(lead);

  if (client?.doNotContact) return <p className="error">{t.contact.blocked}</p>;

  const name = (c: Channel) => t.contact.channels[c.kind];
  const reset = () => {
    setAsking(null);
    setAgreed(false);
    setMessage('');
  };

  /** Ссылка на канал. В демо адреса выдуманные и не открываются. */
  function link(channel: Channel, label: string, className: string, onClick?: () => void) {
    return demo ? (
      <button
        type="button"
        className={className}
        onClick={() => {
          onClick?.();
          setMessage(t.contact.demoLink);
        }}
      >
        {label}
      </button>
    ) : (
      <a className={`button ${className}`} href={channel.href} target={channel.kind === 'email' ? undefined : '_blank'} rel="noopener noreferrer" onClick={onClick}>
        {label}
      </a>
    );
  }

  async function record() {
    if (!date || !how.trim()) return setMessage(t.contact.consentNeeded);
    try {
      await onConsent({ date, how: how.trim() });
      setAsking(null);
      setMessage(t.crm.savedNow);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  const current = asking && gate(asking.kind, lead.address.country, client);

  return (
    <div className="contact-actions">
      {list.length === 0 && <p className="muted small">{t.contact.none}</p>}
      <div className="actions">
        {list.map((channel) =>
          gate(channel.kind, lead.address.country, client).state === 'open' ? (
            <span key={channel.href}>{link(channel, `${name(channel)}: ${channel.to}`, '')}</span>
          ) : (
            <button
              key={channel.href}
              type="button"
              aria-expanded={asking?.href === channel.href}
              onClick={() => {
                reset();
                setAsking(channel);
              }}
            >
              {name(channel)}: {channel.to}
            </button>
          ),
        )}
      </div>

      {asking && current?.state === 'warn' && (
        <div className="consent-warning" role="group" aria-label={t.contact.warnTitle(name(asking), asking.to)}>
          <strong>{t.contact.warnTitle(name(asking), asking.to)}</strong>
          {current.reasons.includes('law') && (
            <>
              <p>
                {t.contact.needConsent} {(t.rules as Record<string, string>)[rule.country] ?? t.rules.other}
              </p>
              <p className="muted small">
                {t.contact.checked(formatDate(rule.checkedAt, lang), rule.verified === 'read')}{' '}
                {rule.links.map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.title}
                  </a>
                ))}
              </p>
            </>
          )}
          {current.reasons.includes('whatsapp') && (
            <p>
              {t.platforms.whatsapp}{' '}
              <a href={PLATFORM_NOTES.whatsapp.url} target="_blank" rel="noopener noreferrer">
                whatsappbusiness.com/policy
              </a>
            </p>
          )}
          {asking.kind === 'telegram' && <p>{t.platforms.telegram}</p>}
          <p className="muted small">{t.contact.disclaimer}</p>
          <label className="field">
            {t.contact.consentDate}
            <input type="date" value={date} max={localDate(new Date())} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            {t.contact.consentHow}
            <input value={how} onChange={(e) => setHow(e.target.value)} maxLength={300} placeholder={t.contact.consentHowPlaceholder} />
          </label>
          <button type="button" className="primary" onClick={record}>
            {client ? t.contact.record : t.contact.saveAndRecord}
          </button>
          <label className="check">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            {t.contact.understand}
          </label>
          <div className="actions">
            {agreed ? (
              link(asking, t.contact.openLink(name(asking)), '', () => void onOverride(asking.kind).catch(() => {}))
            ) : (
              <button type="button" disabled>
                {t.contact.openLink(name(asking))}
              </button>
            )}
            <button type="button" onClick={reset}>
              {t.contact.cancel}
            </button>
          </div>
        </div>
      )}

      {client?.consent && (
        <p className="small">
          {t.contact.consentIs(formatDate(client.consent.date, lang), client.consent.how)}{' '}
          <button type="button" className="link" onClick={() => void onConsent(null).catch((e: Error) => setMessage(e.message))}>
            {t.contact.removeConsent}
          </button>
        </p>
      )}
      {rule.regime === 'optout' && <p className="muted small">{t.contact.optoutNote}</p>}
      {needsConsent(rule) && lead.phones.length > 0 && <p className="muted small">{t.contact.callNote}</p>}
      <p className="muted small">{t.contact.nothingSent}</p>
      <p role="status" className="small">
        {message}
      </p>
    </div>
  );
}
