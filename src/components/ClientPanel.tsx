'use client';

import { useEffect, useRef, useState } from 'react';
import { localDate, notifyBy, STAGES, type Client, type Patch, type Stage } from '@/lib/crm/model.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { categoryLabel } from '@/lib/leads/categories.ts';
import { formatDate } from './Clients.tsx';
import { ContactActions } from './ContactActions.tsx';
import { SiteEditor } from './SiteEditor.tsx';
import type { Flush } from './flush.ts';
import { StatusBadge } from './status.tsx';
import { TextsPanel } from './TextsPanel.tsx';
import type { Crm } from './useCrm.ts';

const historyDetail = (kind: string, detail = '') => (kind === 'stage' ? ru.crm.stages[detail as Stage] : detail);

/** Родитель задаёт key={client.id}: черновики полей не переезжают между клиентами. */
export function ClientPanel({ crm, client, onClose }: { crm: Crm; client: Client; onClose: () => void }) {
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
      setMessage(ru.crm.savedNow);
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
    if (!draftSaved) setError(ru.site.invalid);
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
            {[categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup), address].filter(Boolean).join(' · ')}
          </p>
          <StatusBadge status={lead.status} />
        </div>
        <button type="button" className="icon-button" onClick={close} aria-label={ru.crm.close}>
          ✕
        </button>
      </header>

      <p ref={alert} className="error" role="alert">
        {error}
      </p>

      <label className="field">
        {ru.crm.stage}
        <select value={client.stage} onChange={(e) => void patch({ stage: e.target.value as Stage })}>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {ru.crm.stages[s]}
            </option>
          ))}
        </select>
      </label>

      <label className="check">
        <input type="checkbox" checked={client.doNotContact} onChange={(e) => void patch({ doNotContact: e.target.checked })} />
        {ru.crm.dnc}
      </label>
      <p className="muted small">{ru.crm.dncHint}</p>

      <dl className="panel-contacts">
        <div>
          <dt>{ru.card.phone}</dt>
          <dd>
            {lead.phones.length === 0 && <span className="muted">{ru.card.none}</span>}
            {lead.phones.map((p) => (
              <span key={p.value} className="contact">
                {crm.demo || client.doNotContact ? p.value : <a href={`tel:${p.value.replace(/[^\d+]/g, '')}`}>{p.value}</a>}
              </span>
            ))}
          </dd>
        </div>
        {(
          [
            [ru.card.email, lead.emails],
            [ru.card.social, [...lead.websites, ...lead.socials]],
          ] as const
        ).map(([title, items]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{items.map((i) => i.value).join(', ') || <span className="muted">{ru.card.none}</span>}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="contact-title">
        <h3 id="contact-title">{ru.contact.title}</h3>
        <ContactActions
          lead={lead}
          client={client}
          demo={crm.demo}
          onConsent={(consent) => crm.patch(client.id, { consent })}
          onOverride={(channel) => crm.patch(client.id, { override: channel })}
        />
      </section>

      <fieldset onBlur={() => void flush()}>
        <legend>{ru.crm.next}</legend>
        <div className="next-row">
          <label className="field">
            {ru.crm.nextDate}
            <input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
          </label>
          <label className="field">
            {ru.crm.nextText}
            <input value={nextText} onChange={(e) => setNextText(e.target.value)} maxLength={300} placeholder={ru.crm.nextPlaceholder} />
          </label>
        </div>
      </fieldset>
      <label className="field">
        {ru.crm.notes}
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => void flush()} maxLength={5000} rows={4} />
      </label>
      <p className="muted small" role="status">
        {message || ru.crm.autosave}
      </p>

      <section aria-labelledby="notify-title">
        <h3 id="notify-title">{ru.crm.notify}</h3>
        <p>{client.notifiedAt ? ru.crm.notifiedOn(formatDate(client.notifiedAt)) : ru.crm.notifyBy(formatDate(notifyBy(client.createdAt)))}</p>
        <button type="button" onClick={() => void patch({ notifiedAt: client.notifiedAt ? null : localDate(new Date()) })}>
          {client.notifiedAt ? ru.crm.undoNotified : ru.crm.markNotified}
        </button>
        <p className="muted small">{ru.crm.notifyHint}</p>
      </section>

      <section aria-labelledby="texts-title">
        <h3 id="texts-title">{ru.texts.title}</h3>
        {client.doNotContact ? <p className="error">{ru.texts.blocked}</p> : <TextsPanel ref={texts} crm={crm} client={client} />}
      </section>

      <section aria-labelledby="site-title">
        <h3 id="site-title">{ru.site.title}</h3>
        {client.doNotContact ? <p className="error">{ru.texts.blocked}</p> : <SiteEditor ref={site} crm={crm} client={client} />}
      </section>

      <details>
        <summary>{ru.crm.history}</summary>
        <ul className="history">
          {[...client.history].reverse().map((h, i) => (
            <li key={i}>
              <span className="muted small">{new Date(h.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</span>{' '}
              {[ru.crm.historyKinds[h.kind], historyDetail(h.kind, h.detail)].filter(Boolean).join(': ')}
            </li>
          ))}
        </ul>
      </details>

      <section className="danger-zone">
        {removing ? (
          <>
            <p>{ru.crm.removeWarn}</p>
            <div className="actions">
              <button type="button" className="danger" onClick={remove}>
                {ru.crm.removeConfirm}
              </button>
              <button type="button" onClick={() => setRemoving(false)}>
                {ru.crm.keep}
              </button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => setRemoving(true)}>
            {ru.crm.remove}
          </button>
        )}
      </section>
    </dialog>
  );
}
