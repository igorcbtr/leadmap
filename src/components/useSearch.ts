'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ru } from '@/lib/i18n/ru.ts';
import type { Area, BBox, Lead, SearchSnapshot } from '@/lib/types.ts';
import { api } from './api.ts';

export type SearchTarget = { areaId: string } | { bbox: BBox };

const FINISHED = new Set(['done', 'error', 'cancelled']);
const POLL_MS = 1000;

export function useSearch() {
  const [snapshot, setSnapshot] = useState<SearchSnapshot | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const last = useRef<SearchTarget | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(async (target: SearchTarget, force = false) => {
    controller.current?.abort();
    const current = (controller.current = new AbortController());
    last.current = target;
    setStarting(true);
    setError('');
    try {
      let next = await api<SearchSnapshot>('/api/search', { body: { ...target, force }, signal: current.signal });
      setLeads(next.leads ?? []);
      setSnapshot(next);
      setStarting(false);
      let version = next.version;
      let misses = 0;
      while (!FINISHED.has(next.phase) && !current.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        if (current.signal.aborted) return;
        try {
          next = await api<SearchSnapshot>(`/api/search/${next.id}?since=${version}`, { signal: current.signal });
          misses = 0;
        } catch (e) {
          if (++misses >= 3) throw e;
          continue;
        }
        if (next.leads) setLeads(next.leads);
        version = next.version;
        setSnapshot(next);
      }
      if (next.error) setError(next.error);
    } catch (e) {
      if (current.signal.aborted) return;
      setError((e as Error).message);
      setStarting(false);
      setSnapshot(null);
    }
  }, []);

  const cancel = useCallback(async () => {
    controller.current?.abort();
    setStarting(false);
    setError(ru.phase.cancelled);
    if (snapshot) {
      setSnapshot({ ...snapshot, phase: 'cancelled' });
      await api(`/api/search/${snapshot.id}`, { method: 'DELETE' }).catch(() => {});
    }
  }, [snapshot]);

  const refresh = useCallback(() => last.current && run(last.current, true), [run]);

  const busy = starting || (!!snapshot && !FINISHED.has(snapshot.phase));
  const area: Area | null = snapshot?.area ?? null;
  return { snapshot, area, leads, setLeads, error, busy, starting, run, cancel, refresh };
}
