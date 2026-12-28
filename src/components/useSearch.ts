'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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

  // Отметка и проверка сайта меняют записи, пока идёт опрос. Ответ, запрошенный раньше, их не отменяет.
  const changes = useRef(0);
  const changed = useRef(new Map<string, { n: number; lead: Lead }>());
  const update = useCallback((updated: Lead[]) => {
    const n = ++changes.current;
    for (const lead of updated) changed.current.set(lead.id, { n, lead });
    const byId = new Map(updated.map((l) => [l.id, l]));
    setLeads((list) => list.map((l) => byId.get(l.id) ?? l));
  }, []);
  /** sent: сколько изменений было, когда уходил запрос. */
  const receive = useCallback((list: Lead[], sent: number) => {
    setLeads(
      list.map((l) => {
        const local = changed.current.get(l.id);
        return local && local.n > sent ? local.lead : l;
      }),
    );
  }, []);

  const run = useCallback(async (target: SearchTarget, force = false) => {
    controller.current?.abort();
    const current = (controller.current = new AbortController());
    last.current = target;
    setStarting(true);
    setError('');
    try {
      let sent = changes.current;
      let next = await api<SearchSnapshot>('/api/search', { body: { ...target, force }, signal: current.signal });
      receive(next.leads ?? [], sent);
      setSnapshot(next);
      setStarting(false);
      let version = next.version;
      let misses = 0;
      while (!FINISHED.has(next.phase) && !current.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        if (current.signal.aborted) return;
        try {
          sent = changes.current;
          next = await api<SearchSnapshot>(`/api/search/${next.id}?since=${version}`, { signal: current.signal });
          misses = 0;
        } catch (e) {
          if (++misses >= 3) throw e;
          continue;
        }
        if (next.leads) receive(next.leads, sent);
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
  }, [receive]);

  const cancel = useCallback(async () => {
    controller.current?.abort();
    setStarting(false);
    if (snapshot) {
      setSnapshot({ ...snapshot, phase: 'cancelled' });
      await api(`/api/search/${snapshot.id}`, { method: 'DELETE' }).catch(() => {});
    }
  }, [snapshot]);

  const refresh = useCallback(() => last.current && run(last.current, true), [run]);

  const busy = starting || (!!snapshot && !FINISHED.has(snapshot.phase));
  const area: Area | null = snapshot?.area ?? null;
  return { snapshot, area, leads, setLeads, update, error, busy, starting, run, cancel, refresh };
}
