'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { identityIndex } from '@/lib/crm/identity.ts';
import { EXAMPLE_CLIENT } from '@/lib/demo/seed.ts';
import { localDate, todayLists, type Client } from '@/lib/crm/model.ts';
import { formatDateTime } from '@/lib/i18n/index.ts';
import { LangToggle, useI18n } from './i18n.tsx';
import { evaluate, strip } from '@/lib/leads/evaluate.ts';
import { DEFAULT_FILTERS, filterLeads, type Filters } from '@/lib/leads/filter.ts';
import { CHECK_LIMIT } from '@/lib/limits.ts';
import { DEMO_HISTORY_CHECKS } from '@/lib/sources/demo.ts';
import type { Lead, ManualMark, Mark } from '@/lib/types.ts';
import { siteTargets } from '@/lib/website/classify.ts';
import { normalizeUrl } from '@/lib/website/urls.ts';
import { api } from './api.ts';
import { Attribution } from './Attribution.tsx';
import { DemoIntro, useIntro } from './DemoIntro.tsx';
import { ClientPanel } from './ClientPanel.tsx';
import { Clients } from './Clients.tsx';
import { FilterPanel } from './FilterPanel.tsx';
import { LeadCard } from './LeadCard.tsx';
import { LeadList } from './LeadList.tsx';
import { Logo } from './Logo.tsx';
import { SearchBar } from './SearchBar.tsx';
import { useTheme } from './theme.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import { Today } from './Today.tsx';
import { useCrm } from './useCrm.ts';
import { useSearch } from './useSearch.ts';

const MapView = dynamic(() => import('./MapView.tsx'), { ssr: false });
const DEMO_MARKS_KEY = 'leadmap.demo.marks';

function readDemoMarks(): Record<string, Mark> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(DEMO_MARKS_KEY) ?? '{}') as Record<string, Mark>;
  } catch {
    return {};
  }
}

interface Props {
  demo: boolean;
  mapStyle: string;
  mapStyleDark: string;
}

export default function App({ demo, mapStyle, mapStyleDark }: Props) {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const search = useSearch();
  const { run, setLeads } = search;
  const crm = useCrm(demo, lang);
  const intro = useIntro(demo);
  const [screen, setScreen] = useState<'search' | 'clients' | 'today'>('search');
  const [openClient, setOpenClient] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reveal, setReveal] = useState(0);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [demoMarks, setDemoMarks] = useState(readDemoMarks);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState('');
  const [visible, setVisible] = useState<string[]>([]);
  const returnFocus = useRef<string | null>(null);
  // Момент последней проверки: проверенное за последний час повторно не берётся.
  const [now, setNow] = useState(() => Date.now());

  // В демо сразу есть что посмотреть.
  useEffect(() => {
    if (demo) void run({ areaId: 'demo/city' });
  }, [demo, run]);

  const { isRemoved } = crm;
  const all = useMemo(() => {
    if (!demo) return search.leads.filter((lead) => !isRemoved(lead));
    const marks = new Map(Object.entries(demoMarks));
    return search.leads
      .filter((lead) => !isRemoved(lead))
      .map((lead) =>
        marks.has(lead.id)
          ? evaluate(strip(lead), { checks: DEMO_HISTORY_CHECKS, marks }, new Set(), lead.hidden.includes('chain'))
          : lead,
      );
  }, [demo, demoMarks, search.leads, isRemoved]);

  const filtered = useMemo(() => filterLeads(all, filters), [all, filters]);
  const selected = useMemo(() => all.find((l) => l.id === selectedId) ?? null, [all, selectedId]);

  const newSearch = useCallback(
    (target: Parameters<typeof run>[0]) => {
      setSelectedId(null);
      setNotice('');
      setFilters((f) => ({ ...f, category: '', text: '' }));
      // На телефоне прогресс и результат видны на вкладке списка.
      setView('list');
      void run(target);
    },
    [run],
  );

  const selectFromList = useCallback((lead: Lead) => {
    returnFocus.current = lead.id;
    setSelectedId(lead.id);
    setView('map');
  }, []);

  const selectFromMap = useCallback((id: string) => {
    returnFocus.current = id;
    setSelectedId(id);
    setReveal((n) => n + 1);
  }, []);

  const close = useCallback(() => {
    setSelectedId(null);
    const id = returnFocus.current;
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-lead="${CSS.escape(id ?? '')}"]`)?.focus());
  }, []);

  const replace = useCallback(
    (updated: Lead[]) => {
      const byId = new Map(updated.map((l) => [l.id, l]));
      setLeads((list) => list.map((l) => byId.get(l.id) ?? l));
    },
    [setLeads],
  );

  async function mark(id: string, value: ManualMark | null, url?: string) {
    if (demo) {
      const next = { ...demoMarks };
      if (value) next[id] = { mark: value, url: value === 'has_site' && url ? normalizeUrl(url) : null, at: new Date().toISOString() };
      else delete next[id];
      setDemoMarks(next);
      localStorage.setItem(DEMO_MARKS_KEY, JSON.stringify(next));
      return;
    }
    const { lead } = await api<{ lead: Lead }>('/api/mark', { body: { id, mark: value, url: url || undefined } });
    replace([lead]);
  }

  async function check(ids: string[]) {
    const result = await api<{ leads: Lead[]; checked: number }>('/api/check', { body: { ids } });
    replace(result.leads);
    return result.checked;
  }

  // По списку начиная с первой видимой строки: у самих видимых часто проверять нечего.
  const checkableIds = useMemo(() => {
    const from = Math.max(0, filtered.findIndex((l) => l.id === visible[0]));
    const recent = new Date(now - 3600_000).toISOString();
    const ids: string[] = [];
    for (let i = from; i < filtered.length && ids.length < CHECK_LIMIT; i++) {
      const lead = filtered[i];
      const t = siteTargets(lead);
      if ((t.own.length || t.emailDomains.length || t.nameDomains.length) && !(lead.checkedAt && lead.checkedAt > recent)) ids.push(lead.id);
    }
    return ids;
  }, [filtered, visible, now]);

  async function checkVisible() {
    setChecking(true);
    setNotice('');
    try {
      setNotice(t.results.checked(await check(checkableIds)));
      setNow(Date.now());
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setChecking(false);
    }
  }

  async function logout() {
    await api('/api/auth/logout', { body: {} }).catch(() => {});
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- нужна полная перезагрузка
    window.location.assign('/login');
  }

  const client = crm.clients.find((c) => c.id === openClient) ?? null;
  const todo = useMemo(() => {
    const lists = todayLists(crm.clients, localDate(new Date()));
    return new Set([...lists.overdue, ...lists.today, ...lists.notify].map((c) => c.id)).size;
  }, [crm.clients]);

  /** Удалённый исчезает из списка сразу: на сервере он уже отфильтрован. */
  async function removeClient(removed: Client) {
    await crm.remove(removed);
    if (!demo) setLeads((list) => list.filter((l) => identityIndex([removed], (c) => c.lead)(l) === undefined));
  }

  const { snapshot, busy, starting } = search;
  const when = snapshot?.fetchedAt ? formatDateTime(snapshot.fetchedAt, lang) : '';
  const osm = snapshot?.osm;
  // Причины приходят кодами; в старом кэше мог остаться готовый текст.
  const reasonText = (state: { reason: string; max?: number }) =>
    (t.osmReason as Record<string, (max: number) => string>)[state.reason]?.(state.max ?? 0) ?? state.reason;
  const areaName = !snapshot ? '' : snapshot.area.id === 'bbox' ? t.search.mapArea : (demo && t.demo.areas[snapshot.area.id]) || snapshot.area.name;
  const osmText =
    demo || !osm
      ? ''
      : osm.state === 'ok'
        ? t.results.osmOk(osm.matched, osm.added)
        : osm.state === 'partial'
          ? t.results.osmPartial(reasonText(osm))
          : osm.state === 'failed' || osm.state === 'skipped'
            ? t.results.osmFailed(reasonText(osm))
            : '';
  const phaseText = starting ? t.phase.queued.split(':')[0] : busy && snapshot ? t.phase[snapshot.phase as 'queued' | 'overture' | 'osm'] : '';

  return (
    <div className="app" data-view={view} data-screen={screen}>
      <a className="skip" href="#results">
        {t.results.title}
      </a>
      <header className="topbar">
        <h1>
          <Logo />
        </h1>
        <SearchBar demo={demo} onPick={(area) => newSearch({ areaId: area.id })} />
        <nav className="nav" aria-label={t.nav.label}>
          {(['search', 'clients', 'today'] as const).map((name) => (
            <button key={name} type="button" aria-current={screen === name ? 'page' : undefined} onClick={() => setScreen(name)}>
              {t.nav[name]}
              {name === 'today' && todo > 0 && <span className="count-badge">{todo}</span>}
            </button>
          ))}
        </nav>
        <div className="topbar-actions">
          {demo && (
            <button type="button" className="demo-badge" aria-expanded={intro.open} aria-controls="demo-intro" onClick={intro.toggle}>
              {t.demo.badge}
            </button>
          )}
          <LangToggle />
          <ThemeToggle />
          {!demo && (
            <button type="button" onClick={logout}>
              {t.auth.logout}
            </button>
          )}
        </div>
      </header>

      {demo && intro.open && (
        <DemoIntro
          onClose={intro.toggle}
          onClients={() => setScreen('clients')}
          onExample={
            crm.clients.some((c) => c.id === EXAMPLE_CLIENT)
              ? () => {
                  setScreen('clients');
                  setOpenClient(EXAMPLE_CLIENT);
                }
              : undefined
          }
        />
      )}

      <div className="tabs" role="group" aria-label={t.results.title}>
        <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
          {t.results.listView}
        </button>
        <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
          {t.results.mapView}
        </button>
      </div>

      <main
        className="workspace"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && selectedId) close();
        }}
      >
        <section className="sidebar" id="results" aria-label={t.results.title} tabIndex={-1}>
          <div className="status-bar">
            {busy && (
              <div className="progress">
                <div className="progress-text">
                  <span role="status">{phaseText || t.phase.overture}</span>
                  {snapshot && !starting && <span aria-hidden="true">{t.phase.seconds(Math.round(snapshot.elapsedMs / 1000))}</span>}
                </div>
                <div className="progress-bar" aria-hidden="true" />
                <button type="button" onClick={search.cancel}>
                  {t.phase.cancel}
                </button>
              </div>
            )}
            {snapshot?.phase === 'cancelled' && (
              <p className="muted" role="status">
                {t.phase.cancelled}
              </p>
            )}
            {search.error && (
              <p className="error" role="alert">
                {search.error === 'overture' ? t.errors.overture : search.error}
              </p>
            )}
            {snapshot && (
              <>
                <p className="count">
                  <strong title={areaName}>{areaName.split(',')[0]}</strong>
                  {(all.length > 0 || !busy) && <span role="status">{t.results.shown(filtered.length, all.length)}</span>}
                </p>
                {when && (
                  <p className="muted small">
                    {(snapshot.fromCache ? t.results.fromCache : t.results.fetched)(when)}
                    {snapshot.release ? `, ${t.results.release(snapshot.release)}` : ''}{' '}
                    {!busy && (
                      <button type="button" className="link" onClick={() => void search.refresh()}>
                        {t.results.refresh}
                      </button>
                    )}
                  </p>
                )}
                {osmText && <p className="muted small">{osmText}</p>}
              </>
            )}
          </div>

          {all.length > 0 && <FilterPanel leads={all} filters={filters} onChange={setFilters} />}

          {filtered.length > 0 ? (
            <LeadList leads={filtered} selectedId={selectedId} onSelect={selectFromList} reveal={reveal} onVisible={setVisible} />
          ) : (
            <div className="empty">
              <p>{all.length ? t.results.emptyFilter : busy ? '' : snapshot?.phase === 'done' ? t.results.emptyArea : t.results.start}</p>
              {all.length > 0 && (
                <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)}>
                  {t.results.reset}
                </button>
              )}
            </div>
          )}

          {!demo && filtered.length > 0 && (
            <div className="list-footer">
              <button type="button" onClick={checkVisible} disabled={checking || !checkableIds.length}>
                {checking ? t.results.checking : t.results.checkVisible(checkableIds.length)}
              </button>
              <span role="status" className="muted small">
                {notice}
              </span>
            </div>
          )}
          <Attribution />
        </section>

        <div className="stage">
          <MapView
            key={lang}
            styleUrl={theme === 'dark' ? mapStyleDark : mapStyle}
            dark={theme === 'dark'}
            leads={filtered}
            selected={selected}
            area={search.area}
            onSelect={selectFromMap}
            onSearchArea={(bbox) => newSearch({ bbox })}
          />
          {selected && (
            <LeadCard
              key={selected.id}
              lead={selected}
              demo={demo}
              onClose={close}
              onMark={(value, url) => mark(selected.id, value, url)}
              onCheck={async () => void (await check([selected.id]))}
              client={crm.find(selected) ?? null}
              onSave={async () => void (await crm.save(selected))}
              onOpenClient={setOpenClient}
              onConsent={async (consent) => {
                const saved = await crm.save(selected);
                await crm.patch(saved.id, { consent });
              }}
              onOverride={async (channel) => {
                const saved = crm.find(selected);
                if (saved) await crm.patch(saved.id, { override: channel });
              }}
            />
          )}
        </div>
      </main>
      {screen !== 'search' && (
        <div className="screens">
          {screen === 'clients' ? <Clients crm={crm} onOpen={setOpenClient} /> : <Today clients={crm.clients} onOpen={setOpenClient} />}
        </div>
      )}
      {client && <ClientPanel key={client.id} crm={{ ...crm, remove: removeClient }} client={client} onClose={() => setOpenClient(null)} />}
      <p className="sr-only" role="status">
        {!busy && snapshot ? t.businesses(filtered.length) : ''}
      </p>
    </div>
  );
}
