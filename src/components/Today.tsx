'use client';

import { localDate, notifyBy, todayLists, type Client } from '@/lib/crm/model.ts';
import { useI18n } from './i18n.tsx';
import { formatDate } from '@/lib/i18n/index.ts';

export function Today({ clients, onOpen }: { clients: Client[]; onOpen: (id: string) => void }) {
  const { t, lang } = useI18n();
  const lists = todayLists(clients, localDate(new Date()));
  const sections = [
    { id: 'overdue', title: t.today.overdue, items: lists.overdue, note: (c: Client) => `${formatDate(c.nextDate!, lang)} ${c.nextText}` },
    { id: 'today', title: t.today.today, items: lists.today, note: (c: Client) => c.nextText },
    { id: 'notify', title: t.today.notify, items: lists.notify, note: (c: Client) => t.today.due(formatDate(notifyBy(c.createdAt), lang)) },
  ].filter((s) => s.items.length);

  return (
    <section className="screen" aria-labelledby="today-title">
      <header className="screen-head">
        <h2 id="today-title">{t.today.title}</h2>
      </header>
      {sections.length === 0 && <p className="muted">{t.today.empty}</p>}
      {sections.map((section) => (
        <section key={section.id} className={`todo ${section.id}`} aria-label={section.title}>
          <h3>
            {section.title} <span className="muted">{section.items.length}</span>
          </h3>
          <ul>
            {section.items.map((client) => (
              <li key={client.id} className="client">
                <button type="button" className="client-name" data-client={client.id} onClick={() => onOpen(client.id)}>
                  {client.lead.name}
                </button>
                <span className="small">{section.note(client)}</span>
                <span className="muted small">{t.crm.stages[client.stage]}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
