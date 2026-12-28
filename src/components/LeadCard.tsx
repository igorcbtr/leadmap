'use client';

import { useEffect, useRef, useState } from 'react';
import { evidenceText } from '@/lib/i18n/index.ts';
import { useI18n } from './i18n.tsx';
import { categoryLabel } from '@/lib/leads/categories.ts';
import type { Client, Consent } from '@/lib/crm/model.ts';
import type { Contact, Lead, ManualMark } from '@/lib/types.ts';
import { isMessengerUrl } from '@/lib/outreach/channels.ts';
import { siteTargets } from '@/lib/website/classify.ts';
import { normalizeUrl } from '@/lib/website/urls.ts';
import { ContactActions } from './ContactActions.tsx';
import { StatusBadge } from './status.tsx';

interface Props {
  lead: Lead;
  demo: boolean;
  onClose: () => void;
  onMark: (mark: ManualMark | null, url?: string) => Promise<void>;
  onCheck: () => Promise<void>;
  client: Client | null;
  onSave: () => Promise<void>;
  onOpenClient: (id: string) => void;
  onConsent: (consent: Consent | null) => Promise<void>;
  onOverride: (channel: string) => Promise<void>;
}

function Contacts({ title, items, href, demo }: { title: string; items: Contact[]; href: (v: string) => string | null; demo?: boolean }) {
  const { t } = useI18n();
  const source = (s: string) => (s === 'demo' || s === 'демо' ? t.card.demoSource : s);
  // Ссылка на мессенджер открывается только через блок «Связаться» с его предупреждением.
  return (
    <>
      <dt>{title}</dt>
      <dd>
        {items.length === 0 && <span className="muted">{t.card.none}</span>}
        {items.map((item) => {
          const link = demo || isMessengerUrl(item.value) ? null : href(item.value);
          return (
            <span key={item.value} className="contact">
              {link ? (
                <a href={link} target={link.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">
                  {item.value}
                </a>
              ) : (
                <span>{item.value}</span>
              )}
              <span className="muted small">{t.card.source(source(item.source))}</span>
            </span>
          );
        })}
      </dd>
    </>
  );
}

export function googleMapsUrl(lead: Lead): string {
  const query = [lead.name, lead.address.street, lead.address.locality].filter(Boolean).join(', ');
  const where = lead.address.street || lead.address.locality ? query : `${lead.name} ${lead.lat},${lead.lon}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`;
}

/** Родитель задаёт key={lead.id}, поэтому состояние формы не переезжает между бизнесами. */
export function LeadCard({ lead, demo, onClose, onMark, onCheck, client, onSave, onOpenClient, onConsent, onOverride }: Props) {
  const { t, lang } = useI18n();
  const blocked = !!client?.doNotContact;
  const heading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const targets = siteTargets(lead);
  const checkable = targets.own.length > 0 || targets.emailDomains.length > 0 || targets.nameDomains.length > 0;

  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  async function act(name: string, action: () => Promise<void>) {
    setBusy(name);
    setError('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const address = [lead.address.street, lead.address.locality, lead.address.region, lead.address.postcode, lead.address.country].filter(Boolean).join(', ');

  return (
    <article className="card" aria-labelledby="card-title">
      <header>
        <div>
          <h2 id="card-title" tabIndex={-1} ref={heading}>
            {lead.name}
          </h2>
          <p className="muted">{categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup, lang)}</p>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t.card.close}>
          ✕
        </button>
      </header>

      <div className="card-summary">
        <StatusBadge status={lead.status} />
        <span>
          {t.card.score}: <strong>{t.card.scoreOf(lead.score)}</strong>
        </span>
        {lead.hidden.map((reason) => (
          <span key={reason} className="tag">
            {t.hidden[reason]}
          </span>
        ))}
      </div>

      <div className="crm-box">
        {client ? (
          <>
            <span>
              {t.crm.saved}: <strong>{t.crm.stages[client.stage]}</strong>
            </span>
            {client.doNotContact && <span className="tag danger">{t.crm.dnc}</span>}
            <button type="button" onClick={() => onOpenClient(client.id)}>
              {t.crm.open}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="primary" disabled={!!busy} onClick={() => act('save', onSave)}>
              {t.crm.save}
            </button>
            <p className="muted small">{t.crm.saveHint}</p>
          </>
        )}
      </div>

      <dl>
        <Contacts title={t.card.phone} items={lead.phones} href={(v) => (blocked ? null : `tel:${v.replace(/[^\d+]/g, '')}`)} />
        {/* Письмо открывается только из блока «Связаться». */}
        <Contacts title={t.card.email} items={lead.emails} href={() => null} />
        <Contacts title={t.card.website} items={lead.websites} href={normalizeUrl} demo={demo} />
        <Contacts title={t.card.social} items={lead.socials} href={(v) => (blocked ? null : normalizeUrl(v))} demo={demo} />
        <dt>{t.card.address}</dt>
        <dd>{address || <span className="muted">{t.card.none}</span>}</dd>
        <dt>{t.card.sources}</dt>
        <dd>{lead.sources.map((s) => (s === 'OSM' ? 'OpenStreetMap' : s === 'demo' || s === 'демо' ? t.card.demoSource : s)).join(', ')}</dd>
      </dl>
      {demo && <p className="muted small">{t.card.fakeLink}</p>}

      <section>
        <h3>{t.contact.title}</h3>
        <ContactActions lead={lead} client={client} demo={demo} onConsent={onConsent} onOverride={onOverride} />
      </section>

      <section>
        <h3>{t.card.why}</h3>
        <ul>
          {lead.evidence.map((e, i) => (
            <li key={i}>{evidenceText(e, lang)}</li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{t.card.scoreWhy}</h3>
        <ul className="reasons">
          {lead.reasons.map((r) => (
            <li key={r.code}>
              <span>{(t.score as Record<string, string>)[r.code] ?? r.code}</span>
              <span>{r.delta > 0 ? `+${r.delta}` : r.delta}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="actions">
        {!demo && (
          <>
            <a className="button" href={googleMapsUrl(lead)} target="_blank" rel="noopener noreferrer">
              {t.card.google}
            </a>
            <button type="button" onClick={() => act('check', onCheck)} disabled={!checkable || !!busy} aria-describedby={checkable ? undefined : 'no-check'}>
              {busy === 'check' ? t.card.checking : t.card.check}
            </button>
          </>
        )}
      </div>
      {!demo && !checkable && (
        <p id="no-check" className="muted small">
          {t.card.nothingToCheck}
        </p>
      )}

      <fieldset>
        <legend>{t.card.manual}</legend>
        <label className="field">
          {t.card.siteUrl}
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={300} />
        </label>
        <div className="actions">
          {(['no_site', 'has_site', 'closed'] as const).map((mark) => (
            <button key={mark} type="button" aria-pressed={lead.mark?.mark === mark} disabled={!!busy} onClick={() => act(mark, () => onMark(mark, url))}>
              {t.marks[mark]}
            </button>
          ))}
          {lead.mark && (
            <button type="button" className="link" disabled={!!busy} onClick={() => act('clear', () => onMark(null))}>
              {t.card.clearMark}
            </button>
          )}
        </div>
      </fieldset>
      <p className="error" role="alert">
        {error}
      </p>
      <p className="muted small">{t.card.law}</p>
    </article>
  );
}
