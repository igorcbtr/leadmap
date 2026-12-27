'use client';

import { useMemo } from 'react';
import { ru } from '@/lib/i18n/ru.ts';
import { categoryLabel, groupLabel } from '@/lib/leads/categories.ts';
import { categoryKey, DEFAULT_FILTERS, type Filters } from '@/lib/leads/filter.ts';
import { HIDDEN_REASONS, SITE_STATUSES, type Lead } from '@/lib/types.ts';
import { STATUS_COLORS } from './status.tsx';

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

function categoryOptions(leads: Lead[]) {
  const groups = new Map<string, { count: number; items: Map<string, { label: string; count: number }> }>();
  for (const lead of leads) {
    const group = lead.categoryGroup ?? '';
    const entry = groups.get(group) ?? { count: 0, items: new Map() };
    groups.set(group, entry);
    entry.count++;
    const key = categoryKey(lead);
    if (!key) continue;
    const item = entry.items.get(key) ?? { label: categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup), count: 0 };
    item.count++;
    entry.items.set(key, item);
  }
  return [...groups]
    .filter(([group]) => group)
    .sort((a, b) => b[1].count - a[1].count);
}

export function FilterPanel({ leads, filters, onChange }: { leads: Lead[]; filters: Filters; onChange: (f: Filters) => void }) {
  const groups = useMemo(() => categoryOptions(leads), [leads]);
  const counts = useMemo(() => {
    const out = new Map<string, number>();
    for (const lead of leads) out.set(lead.status, (out.get(lead.status) ?? 0) + 1);
    return out;
  }, [leads]);
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });

  return (
    <div className="filters">
      <div className="filter-row">
        <input
          type="search"
          value={filters.text}
          onChange={(e) => set({ text: e.target.value })}
          aria-label={ru.filters.text}
          placeholder={ru.filters.text}
        />
      </div>
      <details>
        <summary>{ru.filters.title}</summary>
        <div className="filter-body">
          <fieldset>
            <legend>{ru.filters.status}</legend>
            <div className="chips">
              {SITE_STATUSES.map((status) => (
                <label key={status} className="chip">
                  <input type="checkbox" checked={filters.statuses.includes(status)} onChange={() => set({ statuses: toggle(filters.statuses, status) })} />
                  <span className="dot" style={{ background: STATUS_COLORS[status] }} aria-hidden="true" />
                  {ru.status[status]} <span className="muted">{(counts.get(status) ?? 0).toLocaleString('ru-RU')}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            {ru.filters.group}
            <select value={filters.category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">{ru.filters.anyGroup}</option>
              {groups.map(([group, { count, items }]) => (
                <optgroup key={group} label={groupLabel(group)}>
                  <option value={`g:${group}`}>
                    {groupLabel(group)}: все ({count})
                  </option>
                  {[...items]
                    .sort((a, b) => b[1].count - a[1].count)
                    .map(([key, item]) => (
                      <option key={key} value={`c:${key}`}>
                        {item.label} ({item.count})
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="filter-row">
            <label className="check">
              <input type="checkbox" checked={filters.phone} onChange={(e) => set({ phone: e.target.checked })} />
              {ru.filters.phone}
            </label>
            <label className="check">
              <input type="checkbox" checked={filters.email} onChange={(e) => set({ email: e.target.checked })} />
              {ru.filters.email}
            </label>
          </div>
          <label className="field">
            <span>
              {ru.filters.minScore}: <output>{filters.minScore}</output>
            </span>
            <input type="range" min={0} max={100} step={5} value={filters.minScore} onChange={(e) => set({ minScore: Number(e.target.value) })} />
          </label>
          <fieldset>
            <legend>{ru.filters.showHidden}</legend>
            <div className="filter-row">
              {HIDDEN_REASONS.map((reason) => (
                <label key={reason} className="check">
                  <input type="checkbox" checked={filters.showHidden.includes(reason)} onChange={() => set({ showHidden: toggle(filters.showHidden, reason) })} />
                  {ru.hidden[reason]}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="button" className="link" onClick={() => onChange(DEFAULT_FILTERS)}>
            {ru.results.reset}
          </button>
        </div>
      </details>
    </div>
  );
}
