'use client';

import { useState } from 'react';
import { toCsv } from '@/lib/crm/csv.ts';
import { localDate, STAGES, type Client, type Stage } from '@/lib/crm/model.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { categoryLabel } from '@/lib/leads/categories.ts';
import { ProfileSettings } from './ProfileSettings.tsx';
import type { Crm } from './useCrm.ts';

export const formatDate = (date: string) => date.slice(0, 10).split('-').reverse().join('.');

/** Выгрузка из демо: файл собирается в браузере, на сервер ничего не уходит. */
function downloadDemoCsv(clients: Client[]) {
  const url = URL.createObjectURL(new Blob([toCsv(clients)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `leadmap-clients-${localDate(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function Clients({ crm, onOpen }: { crm: Crm; onOpen: (id: string) => void }) {
  const [error, setError] = useState('');
  const move = (client: Client, stage: Stage) => {
    setError('');
    crm.patch(client.id, { stage }).catch((e: Error) => setError(e.message));
  };

  return (
    <section className="screen" aria-labelledby="clients-title">
      <header className="screen-head">
        <h2 id="clients-title">{ru.crm.title}</h2>
        {crm.clients.length > 0 &&
          (crm.demo ? (
            <button type="button" onClick={() => downloadDemoCsv(crm.clients)}>
              {ru.crm.export}
            </button>
          ) : (
            <a className="button" href="/api/clients/export" download>
              {ru.crm.export}
            </a>
          ))}
      </header>
      {crm.demo && <p className="muted small">{ru.crm.demoNote}</p>}
      <p className="error" role="alert">
        {error || crm.error}
      </p>
      <ProfileSettings crm={crm} />
      {crm.clients.length === 0 ? (
        <p className="muted">{ru.crm.empty}</p>
      ) : (
        <>
          <p className="muted small">{ru.crm.exportHint}</p>
          <div className="board">
            {STAGES.map((stage) => {
              const items = crm.clients.filter((c) => c.stage === stage);
              return (
                <section key={stage} className="column" aria-label={ru.crm.stages[stage]}>
                  <h3>
                    {ru.crm.stages[stage]} <span className="muted">{items.length}</span>
                  </h3>
                  {items.length === 0 && <p className="muted small">{ru.crm.nothingInColumn}</p>}
                  <ul>
                    {items.map((client) => (
                      <li key={client.id} className="client">
                        <button type="button" className="client-name" data-client={client.id} onClick={() => onOpen(client.id)}>
                          {client.lead.name}
                        </button>
                        <span className="muted small">{categoryLabel(client.lead.category, client.lead.basicCategory, client.lead.categoryGroup)}</span>
                        {client.doNotContact && <span className="tag danger">{ru.crm.dnc}</span>}
                        {client.nextDate && (
                          <span className="small">
                            {formatDate(client.nextDate)} {client.nextText}
                          </span>
                        )}
                        <select aria-label={ru.crm.stageFor(client.lead.name)} value={client.stage} onChange={(e) => move(client, e.target.value as Stage)}>
                          {STAGES.map((s) => (
                            <option key={s} value={s}>
                              {ru.crm.stages[s]}
                            </option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
