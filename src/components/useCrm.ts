'use client';

// Клиенты: в личном режиме через сервер, в демо только в этом браузере.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { identityIndex, identityKeys } from '@/lib/crm/identity.ts';
import { applyPatch, createClient, newer, type Client, type Patch } from '@/lib/crm/model.ts';
import { demoSeed } from '@/lib/demo/seed.ts';
import type { UiLang } from '@/lib/i18n/lang.ts';
import { templateDraft } from '@/lib/site/content.ts';
import type { SiteDraft } from '@/lib/site/schema.ts';
import { templateText } from '@/lib/outreach/templates.ts';
import { DEFAULT_SETTINGS, type AiStatus, type Lang, type Settings, type TextKind } from '@/lib/outreach/types.ts';
import type { Lead } from '@/lib/types.ts';
import { api } from './api.ts';

const DEMO_KEY = 'leadmap.demo.crm';

/** Всё, что демо хранит в браузере, начинается так. */
export function resetDemo() {
  for (const key of Object.keys(localStorage)) if (key.startsWith('leadmap.demo.')) localStorage.removeItem(key);
  window.location.reload();
}

interface State {
  clients: Client[];
  settings: Settings;
  /** Только демо: ключи удалённых бизнесов. На сервере вместо них хэши. */
  removed: string[];
  /** null: демо или ещё не загружено. */
  ai: AiStatus | null;
  /** Только демо: на каком языке лежат нетронутые примеры. После первого изменения исчезает. */
  seed?: UiLang;
}

const EMPTY: State = { clients: [], settings: DEFAULT_SETTINGS, removed: [], ai: null };

/** Расход за месяц только растёт: меньшее число приходит из запоздавшего ответа. Новый месяц начинается заново. */
function freshAi(old: AiStatus | null, next: AiStatus | null, sameMonth: boolean): AiStatus | null {
  return old && next && sameMonth && old.spentUsd > next.spentUsd ? { ...next, spentUsd: old.spentUsd } : next;
}

const thisMonth = () => new Date().toISOString().slice(0, 7);

/** Сохранённое в браузере, а при первом открытии и после смены языка нетронутые примеры заново. */
function readDemo(lang: UiLang): State {
  try {
    const stored = JSON.parse(localStorage.getItem(DEMO_KEY) ?? 'null') as Partial<State> | null;
    if (stored && (!stored.seed || stored.seed === lang)) return { ...EMPTY, ...stored };
    const state: State = { ...EMPTY, ...demoSeed(lang, new Date()), seed: lang };
    localStorage.setItem(DEMO_KEY, JSON.stringify(state));
    return state;
  } catch {
    // Хранилище запрещено: примеры живут только в открытой вкладке.
    return { ...EMPTY, ...demoSeed(lang, new Date()) };
  }
}

export function useCrm(demo: boolean, lang: UiLang) {
  const [state, setState] = useState<State>(EMPTY);
  const [error, setError] = useState('');

  /** Демо пишет в браузер, личный режим только обновляет картинку. */
  const update = useCallback(
    (change: (s: State) => State) =>
      setState((old) => {
        const next = change(old);
        // Пользователь что-то изменил: примеры больше не подменяются при смене языка.
        if (demo) {
          delete next.seed;
          localStorage.setItem(DEMO_KEY, JSON.stringify(next));
        }
        return next;
      }),
    [demo],
  );
  // Ответы сервера приходят не по порядку. Здесь то, по чему видно, что ответ запоздал.
  const order = useRef({ n: 0, reloaded: 0, settings: 0, settingsDone: 0 });
  const added = useRef(new Map<string, number>());
  const deleted = useRef(new Set<string>());
  const aiMonth = useRef('');

  /** Ответ об уже известном клиенте: никого не добавляет и не заменяет новое старым. */
  const put = useCallback(
    (client: Client) => update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === client.id ? newer(c, client) : c)) })),
    [update],
  );
  const add = useCallback(
    (client: Client) => {
      added.current.set(client.id, ++order.current.n);
      update((s) => ({
        ...s,
        clients: s.clients.some((c) => c.id === client.id) ? s.clients.map((c) => (c.id === client.id ? newer(c, client) : c)) : [...s.clients, client],
      }));
    },
    [update],
  );
  const putAi = useCallback(
    (ai: AiStatus) => {
      const sameMonth = aiMonth.current === thisMonth();
      aiMonth.current = thisMonth();
      update((s) => ({ ...s, ai: freshAi(s.ai, ai, sameMonth) }));
    },
    [update],
  );

  const reload = useCallback(async () => {
    if (demo) return;
    const started = ++order.current.n;
    try {
      const data = await api<Omit<State, 'removed'>>('/api/clients');
      // Более поздняя загрузка уже на экране.
      if (started < order.current.reloaded) return;
      order.current.reloaded = started;
      const sameMonth = aiMonth.current === thisMonth();
      aiMonth.current = thisMonth();
      setState((old) => {
        const known = new Map(old.clients.map((c) => [c.id, c]));
        const clients = data.clients.filter((c) => !deleted.current.has(c.id)).map((c) => newer(known.get(c.id), c));
        const loaded = new Set(clients.map((c) => c.id));
        // Сохранённые, пока шла загрузка, в её ответ могли не попасть.
        const since = old.clients.filter((c) => !loaded.has(c.id) && (added.current.get(c.id) ?? 0) > started);
        return {
          clients: [...clients, ...since],
          settings: order.current.settingsDone > started ? old.settings : data.settings,
          ai: freshAi(old.ai, data.ai, sameMonth),
          removed: [],
        };
      });
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [demo]);

  useEffect(() => {
    // Состояние меняется после ответа сервера, а не во время эффекта.
    void reload();
  }, [reload]);

  // В браузере, а не при первой отрисовке: сервер не знает, что сохранено.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (demo) setState(readDemo(lang));
  }, [demo, lang]);

  const find = useMemo(() => identityIndex(state.clients, (c) => c.lead), [state.clients]);

  const isRemoved = useMemo(() => {
    const removed = new Set(state.removed);
    return (lead: Lead) => removed.size > 0 && identityKeys(lead, false).some((k) => removed.has(k));
  }, [state.removed]);

  const save = useCallback(
    async (lead: Lead): Promise<Client> => {
      const existing = find(lead);
      if (existing) return existing;
      const client = demo
        ? createClient(lead, crypto.randomUUID(), new Date().toISOString())
        : (await api<{ client: Client }>('/api/clients', { body: { placeId: lead.id } })).client;
      add(client);
      return client;
    },
    [demo, find, add],
  );

  const patch = useCallback(
    async (id: string, change: Patch) => {
      if (demo) {
        update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === id ? applyPatch(c, change, new Date().toISOString()) : c)) }));
        return;
      }
      put((await api<{ client: Client }>(`/api/clients/${id}`, { method: 'PATCH', body: change })).client);
    },
    [demo, put, update],
  );

  const remove = useCallback(
    async (client: Client) => {
      if (!demo) await api(`/api/clients/${client.id}`, { method: 'DELETE' });
      deleted.current.add(client.id);
      update((s) => ({
        ...s,
        clients: s.clients.filter((c) => c.id !== client.id),
        removed: demo ? [...s.removed, ...identityKeys(client.lead, true)] : s.removed,
      }));
    },
    [demo, update],
  );

  const saveSettings = useCallback(
    async (settings: Settings) => {
      const n = ++order.current.n;
      if (!demo) await api('/api/settings', { method: 'PUT', body: settings });
      // Пока ждали, могли сохранить настройки новее этих.
      if (n < order.current.settings) return;
      order.current.settings = n;
      order.current.settingsDone = ++order.current.n;
      update((s) => ({ ...s, settings }));
    },
    [demo, update],
  );

  /** Новый текст. Он сразу сохраняется у клиента; возвращается замечание, если есть. */
  const generate = useCallback(
    async (client: Client, kind: TextKind, lang: Lang, useAi: boolean): Promise<string | undefined> => {
      if (demo) {
        const { headline, body, source } = templateText(client.lead, kind, lang, state.settings.sender);
        await patch(client.id, { newText: { kind, lang, headline, body, source } });
        return;
      }
      const result = await api<{ client: Client; notice?: string; ai: AiStatus }>('/api/texts', { body: { clientId: client.id, kind, lang, ai: useAi } });
      putAi(result.ai);
      put(result.client);
      return result.notice;
    },
    [demo, patch, put, putAi, state.settings.sender],
  );

  const makeDraft = useCallback(
    async (client: Client, lang: Lang, useAi: boolean): Promise<{ draft: SiteDraft; notice?: string }> => {
      if (demo) {
        const draft = templateDraft(client.lead, lang, client.draft?.template);
        await patch(client.id, { newDraft: draft });
        return { draft };
      }
      const result = await api<{ client: Client; notice?: string; ai: AiStatus }>('/api/draft', { body: { clientId: client.id, lang, ai: useAi } });
      putAi(result.ai);
      put(result.client);
      return { draft: result.client.draft!, notice: result.notice };
    },
    [demo, patch, put, putAi],
  );

  return { demo, ai: state.ai, generate, makeDraft, clients: state.clients, settings: state.settings, error, reload, find, isRemoved, save, patch, remove, saveSettings };
}

export type Crm = ReturnType<typeof useCrm>;
