'use client';

import { localDate, notifyBy, todayLists, type Client } from '@/lib/crm/model.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { formatDate } from './Clients.tsx';

export function Today({ clients, onOpen }: { clients: Client[]; onOpen: (id: string) => void }) {
  const lists = todayLists(clients, localDate(new Date()));
  const sections = [
    { id: 'overdue', title: ru.today.overdue, items: lists.overdue, note: (c: Client) => `${formatDate(c.nextDate!)} ${c.nextText}` },
    { id: 'today', title: ru.today.today, items: lists.today, note: (c: Client) => c.nextText },
    { id: 'notify', title: ru.today.notify, items: lists.notify, note: (c: Client) => ru.today.due(formatDate(notifyBy(c.createdAt))) },
  ].filter((s) => s.items.length);

  return (
    <section className="screen" aria-labelledby="today-title">
      <header className="screen-head">
        <h2 id="today-title">{ru.today.title}</h2>
      </header>
      {sections.length === 0 && <p className="muted">{ru.today.empty}</p>}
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
                <span className="muted small">{ru.crm.stages[client.stage]}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
