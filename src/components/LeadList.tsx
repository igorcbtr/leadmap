'use client';

import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n.tsx';
import { categoryLabel } from '@/lib/leads/categories.ts';
import type { Lead } from '@/lib/types.ts';
import { StatusBadge } from './status.tsx';

export const ROW_HEIGHT = 92;

interface Props {
  leads: Lead[];
  selectedId: string | null;
  onSelect: (lead: Lead) => void;
  /** Растёт, когда выбор сделан на карте: список прокручивается к строке. */
  reveal: number;
  onVisible: (ids: string[]) => void;
}

export function LeadList({ leads, selectedId, onSelect, reveal, onVisible }: Props) {
  const { t, lang } = useI18n();
  const parent = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const wantsFocus = useRef(false);
  const current = Math.min(active, Math.max(0, leads.length - 1));

  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: leads.length,
    getScrollElement: () => parent.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 6,
    getItemKey: (i) => leads[i].id,
    // Строка с клавиатурным фокусом остаётся в DOM, даже если её прокрутили.
    rangeExtractor: (range) => [...new Set([...defaultRangeExtractor(range), current])].filter((i) => i < range.count).sort((a, b) => a - b),
  });

  const items = virtualizer.getVirtualItems();

  const first = virtualizer.range?.startIndex ?? 0;
  const last = virtualizer.range?.endIndex ?? -1;
  useEffect(() => {
    onVisible(leads.slice(first, last + 1).map((l) => l.id));
  }, [leads, first, last, onVisible]);

  const selectedIndex = selectedId ? leads.findIndex((l) => l.id === selectedId) : -1;
  const seen = useRef(reveal);
  useEffect(() => {
    if (reveal === seen.current || selectedIndex < 0) return;
    seen.current = reveal;
    virtualizer.scrollToIndex(selectedIndex, { align: 'center' });
  }, [reveal, selectedIndex, virtualizer]);

  useEffect(() => {
    if (!wantsFocus.current) return;
    const button = parent.current?.querySelector<HTMLButtonElement>(`[data-index="${current}"] button`);
    if (button) {
      wantsFocus.current = false;
      button.focus({ preventScroll: true });
    }
  });

  function onKeyDown(event: React.KeyboardEvent) {
    const step: Record<string, number> = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: leads.length - 1, PageDown: current + 5, PageUp: current - 5 };
    if (!(event.key in step)) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(leads.length - 1, step[event.key]));
    wantsFocus.current = true;
    setActive(next);
    virtualizer.scrollToIndex(next);
  }

  return (
    <div className="list" ref={parent}>
      <ul aria-label={t.results.title} style={{ height: virtualizer.getTotalSize() }} onKeyDown={onKeyDown}>
        {items.map((item) => {
          const lead = leads[item.index];
          const selected = lead.id === selectedId;
          return (
            <li key={item.key} data-index={item.index} aria-setsize={leads.length} aria-posinset={item.index + 1} style={{ transform: `translateY(${item.start}px)`, height: ROW_HEIGHT }}>
              <button
                type="button"
                className={selected ? 'row selected' : 'row'}
                aria-current={selected ? 'true' : undefined}
                tabIndex={item.index === current ? 0 : -1}
                data-lead={lead.id}
                onFocus={() => setActive(item.index)}
                onClick={() => onSelect(lead)}
              >
                <span className="row-top">
                  <span className="row-name">{lead.name}</span>
                  <span className="score" aria-label={`${t.card.score}: ${t.card.scoreOf(lead.score)}`}>
                    {lead.score}
                  </span>
                </span>
                <span className="row-sub">
                  {[categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup, lang), lead.address.street].filter(Boolean).join(' · ')}
                </span>
                <span className="row-bottom">
                  <StatusBadge status={lead.status} />
                  <span className="muted">{[lead.phones.length ? t.card.phone.toLowerCase() : '', lead.emails.length ? t.card.email.toLowerCase() : ''].filter(Boolean).join(', ')}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
