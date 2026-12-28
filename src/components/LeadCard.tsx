'use client';

import { useEffect, useRef, useState } from 'react';
import { evidenceText, ru } from '@/lib/i18n/ru.ts';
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
  // Ссылка на мессенджер открывается только через блок «Связаться» с его предупреждением.
  return (
    <>
      <dt>{title}</dt>
      <dd>
        {items.length === 0 && <span className="muted">{ru.card.none}</span>}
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
              <span className="muted small">{ru.card.source(item.source)}</span>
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
          <p className="muted">{categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup)}</p>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={ru.card.close}>
          ✕
        </button>
      </header>

      <div className="card-summary">
        <StatusBadge status={lead.status} />
        <span>
          {ru.card.score}: <strong>{ru.card.scoreOf(lead.score)}</strong>
        </span>
        {lead.hidden.map((reason) => (
          <span key={reason} className="tag">
            {ru.hidden[reason]}
          </span>
        ))}
      </div>

      <div className="crm-box">
        {client ? (
          <>
            <span>
              {ru.crm.saved}: <strong>{ru.crm.stages[client.stage]}</strong>
            </span>
            {client.doNotContact && <span className="tag danger">{ru.crm.dnc}</span>}
            <button type="button" onClick={() => onOpenClient(client.id)}>
              {ru.crm.open}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="primary" disabled={!!busy} onClick={() => act('save', onSave)}>
              {ru.crm.save}
            </button>
            <p className="muted small">{ru.crm.saveHint}</p>
          </>
        )}
      </div>

      <dl>
        <Contacts title={ru.card.phone} items={lead.phones} href={(v) => (blocked ? null : `tel:${v.replace(/[^\d+]/g, '')}`)} />
        {/* Письмо открывается только из блока «Связаться». */}
        <Contacts title={ru.card.email} items={lead.emails} href={() => null} />
        <Contacts title={ru.card.website} items={lead.websites} href={normalizeUrl} demo={demo} />
        <Contacts title={ru.card.social} items={lead.socials} href={(v) => (blocked ? null : normalizeUrl(v))} demo={demo} />
        <dt>{ru.card.address}</dt>
        <dd>{address || <span className="muted">{ru.card.none}</span>}</dd>
        <dt>{ru.card.sources}</dt>
        <dd>{lead.sources.map((s) => (s === 'OSM' ? 'OpenStreetMap' : s)).join(', ')}</dd>
      </dl>
      {demo && <p className="muted small">{ru.card.fakeLink}</p>}

      <section>
        <h3>{ru.contact.title}</h3>
        <ContactActions lead={lead} client={client} demo={demo} onConsent={onConsent} onOverride={onOverride} />
      </section>

      <section>
        <h3>{ru.card.why}</h3>
        <ul>
          {lead.evidence.map((e, i) => (
            <li key={i}>{evidenceText(e)}</li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{ru.card.scoreWhy}</h3>
        <ul className="reasons">
          {lead.reasons.map((r) => (
            <li key={r.code}>
              <span>{ru.score[r.code] ?? r.code}</span>
              <span>{r.delta > 0 ? `+${r.delta}` : r.delta}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="actions">
        {!demo && (
          <>
            <a className="button" href={googleMapsUrl(lead)} target="_blank" rel="noopener noreferrer">
              {ru.card.google}
            </a>
            <button type="button" onClick={() => act('check', onCheck)} disabled={!checkable || !!busy} aria-describedby={checkable ? undefined : 'no-check'}>
              {busy === 'check' ? ru.card.checking : ru.card.check}
            </button>
          </>
        )}
      </div>
      {!demo && !checkable && (
        <p id="no-check" className="muted small">
          {ru.card.nothingToCheck}
        </p>
      )}

      <fieldset>
        <legend>{ru.card.manual}</legend>
        <label className="field">
          {ru.card.siteUrl}
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={300} />
        </label>
        <div className="actions">
          {(['no_site', 'has_site', 'closed'] as const).map((mark) => (
            <button key={mark} type="button" aria-pressed={lead.mark?.mark === mark} disabled={!!busy} onClick={() => act(mark, () => onMark(mark, url))}>
              {ru.marks[mark]}
            </button>
          ))}
          {lead.mark && (
            <button type="button" className="link" disabled={!!busy} onClick={() => act('clear', () => onMark(null))}>
              {ru.card.clearMark}
            </button>
          )}
        </div>
      </fieldset>
      <p className="error" role="alert">
        {error}
      </p>
      <p className="muted small">{ru.card.law}</p>
    </article>
  );
}
