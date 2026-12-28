'use client';

import { useEffect, useRef, useState } from 'react';
import { localDate, notifyBy, STAGES, type Client, type Patch, type Stage } from '@/lib/crm/model.ts';
import { useI18n } from './i18n.tsx';
import { formatDate, formatDateTime, type Dictionary } from '@/lib/i18n/index.ts';
import { categoryLabel } from '@/lib/leads/categories.ts';
import { ContactActions } from './ContactActions.tsx';
import { SiteEditor } from './SiteEditor.tsx';
import type { Flush } from './flush.ts';
import { StatusBadge } from './status.tsx';
import { TextsPanel } from './TextsPanel.tsx';
import type { Crm } from './useCrm.ts';

const historyDetail = (t: Dictionary, kind: string, detail = '') => (kind === 'stage' ? t.crm.stages[detail as Stage] : detail);

/** Родитель задаёт key={client.id}: черновики полей не переезжают между клиентами. */
export function ClientPanel({ crm, client, onClose }: { crm: Crm; client: Client; onClose: () => void }) {
  const { t, lang } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [notes, setNotes] = useState(client.notes);
  const [nextDate, setNextDate] = useState(client.nextDate ?? '');
  const [nextText, setNextText] = useState(client.nextText);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const { lead } = client;
  const texts = useRef<Flush>(null);
  const site = useRef<Flush>(null);
  const alert = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);

  async function patch(change: Patch): Promise<boolean> {
    setError('');
    try {
      await crm.patch(client.id, change);
      setMessage(t.crm.savedNow);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }

  const dirty = () => notes !== client.notes || nextDate !== (client.nextDate ?? '') || nextText !== client.nextText;
  const flush = () => (dirty() ? patch({ notes, nextText, nextDate: nextDate || null }) : Promise.resolve(true));

  /** Окно закрывается, только когда всё набранное сохранено. */
  async function close() {
    setError('');
    const results = [await flush(), (await texts.current?.flush()) ?? true];
    const draftSaved = (await site.current?.flush()) ?? true;
    if (!draftSaved) setError(t.site.invalid);
    if (draftSaved && results.every(Boolean)) return onClose();
    // Второй Escape подряд браузер не даёт отменить и закрывает окно сам: открываем снова.
    if (!dialog.current?.open) dialog.current?.showModal();
    alert.current?.scrollIntoView({ block: 'center' });
  }

  async function remove() {
    try {
      await crm.remove(client);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const address = [lead.address.street, lead.address.locality, lead.address.country].filter(Boolean).join(', ');

  return (
    <dialog
      ref={dialog}
      className="panel"
      aria-labelledby="panel-title"
      onCancel={(e) => {
        e.preventDefault();
        void close();
      }}
      onClose={() => {
        if (!dialog.current?.open) void close();
      }}
    >
      <header className="panel-head">
        <div>
          <h2 id="panel-title">{lead.name}</h2>
          <p className="muted">
            {[categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup, lang), address].filter(Boolean).join(' · ')}
          </p>
          <StatusBadge status={lead.status} />
        </div>
        <button type="button" className="icon-button" onClick={close} aria-label={t.crm.close}>
          ✕
        </button>
      </header>

      <p ref={alert} className="error" role="alert">
        {error}
      </p>

      <label className="field">
        {t.crm.stage}
        <select value={client.stage} onChange={(e) => void patch({ stage: e.target.value as Stage })}>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {t.crm.stages[s]}
            </option>
          ))}
        </select>
      </label>

      <label className="check">
        <input type="checkbox" checked={client.doNotContact} onChange={(e) => void patch({ doNotContact: e.target.checked })} />
        {t.crm.dnc}
      </label>
      <p className="muted small">{t.crm.dncHint}</p>

      <dl className="panel-contacts">
        <div>
          <dt>{t.card.phone}</dt>
          <dd>
            {lead.phones.length === 0 && <span className="muted">{t.card.none}</span>}
            {lead.phones.map((p) => (
              <span key={p.value} className="contact">
                {crm.demo || client.doNotContact ? p.value : <a href={`tel:${p.value.replace(/[^\d+]/g, '')}`}>{p.value}</a>}
              </span>
            ))}
          </dd>
        </div>
        {(
          [
            [t.card.email, lead.emails],
            [t.card.social, [...lead.websites, ...lead.socials]],
          ] as const
        ).map(([title, items]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{items.map((i) => i.value).join(', ') || <span className="muted">{t.card.none}</span>}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="contact-title">
        <h3 id="contact-title">{t.contact.title}</h3>
        <ContactActions
          lead={lead}
          client={client}
          demo={crm.demo}
          onConsent={(consent) => crm.patch(client.id, { consent })}
          onOverride={(channel) => crm.patch(client.id, { override: channel })}
        />
      </section>

      <fieldset onBlur={() => void flush()}>
        <legend>{t.crm.next}</legend>
        <div className="next-row">
          <label className="field">
            {t.crm.nextDate}
            <input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
          </label>
          <label className="field">
            {t.crm.nextText}
            <input value={nextText} onChange={(e) => setNextText(e.target.value)} maxLength={300} placeholder={t.crm.nextPlaceholder} />
          </label>
        </div>
      </fieldset>
      <label className="field">
        {t.crm.notes}
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => void flush()} maxLength={5000} rows={4} />
      </label>
      <p className="muted small" role="status">
        {message || t.crm.autosave}
      </p>

      <section aria-labelledby="notify-title">
        <h3 id="notify-title">{t.crm.notify}</h3>
        <p>{client.notifiedAt ? t.crm.notifiedOn(formatDate(client.notifiedAt, lang)) : t.crm.notifyBy(formatDate(notifyBy(client.createdAt), lang))}</p>
        <button type="button" onClick={() => void patch({ notifiedAt: client.notifiedAt ? null : localDate(new Date()) })}>
          {client.notifiedAt ? t.crm.undoNotified : t.crm.markNotified}
        </button>
        <p className="muted small">{t.crm.notifyHint}</p>
      </section>

      <section aria-labelledby="texts-title">
        <h3 id="texts-title">{t.texts.title}</h3>
        {client.doNotContact ? <p className="error">{t.texts.blocked}</p> : <TextsPanel ref={texts} crm={crm} client={client} />}
      </section>

      <section aria-labelledby="site-title">
        <h3 id="site-title">{t.site.title}</h3>
        {client.doNotContact ? <p className="error">{t.texts.blocked}</p> : <SiteEditor ref={site} crm={crm} client={client} />}
      </section>

      <details>
        <summary>{t.crm.history}</summary>
        <ul className="history">
          {[...client.history].reverse().map((h, i) => (
            <li key={i}>
              <span className="muted small">{formatDateTime(h.at, lang)}</span>{' '}
              {[t.crm.historyKinds[h.kind], historyDetail(t, h.kind, h.detail)].filter(Boolean).join(': ')}
            </li>
          ))}
        </ul>
      </details>

      <section className="danger-zone">
        {removing ? (
          <>
            <p>{t.crm.removeWarn}</p>
            <div className="actions">
              <button type="button" className="danger" onClick={remove}>
                {t.crm.removeConfirm}
              </button>
              <button type="button" onClick={() => setRemoving(false)}>
                {t.crm.keep}
              </button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => setRemoving(true)}>
            {t.crm.remove}
          </button>
        )}
      </section>
    </dialog>
  );
}
