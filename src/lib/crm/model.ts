// Клиент и всё, что с ним происходит. Чистые функции: ими пользуются и сервер, и демо в браузере.
import type { SiteDraft } from '../site/schema.ts';
import type { Lead } from '../types.ts';

export const STAGES = ['new', 'contacted', 'replied', 'deal', 'rejected'] as const;
export type Stage = (typeof STAGES)[number];

export interface Consent {
  /** ГГГГ-ММ-ДД */
  date: string;
  how: string;
}

export type HistoryKind =
  | 'saved' | 'stage' | 'notes' | 'next' | 'dncOn' | 'dncOff' | 'consent' | 'consentRemoved'
  | 'override' | 'notified' | 'notifiedRemoved' | 'draft' | 'draftRemoved';

export interface HistoryEntry {
  at: string;
  kind: HistoryKind;
  detail?: string;
}

export interface Client {
  id: string;
  createdAt: string;
  updatedAt: string;
  stage: Stage;
  notes: string;
  nextDate: string | null;
  nextText: string;
  doNotContact: boolean;
  consent: Consent | null;
  /** Когда человеку сообщили, что его данные собраны (ГГГГ-ММ-ДД). */
  notifiedAt: string | null;
  /** Своя копия данных: очистка результатов поиска клиента не трогает. */
  lead: Lead;
  history: HistoryEntry[];
  draft: SiteDraft | null;
}

export interface Patch {
  stage?: Stage;
  notes?: string;
  nextDate?: string | null;
  nextText?: string;
  doNotContact?: boolean;
  consent?: Consent | null;
  notifiedAt?: string | null;
  /** Пользователь осознанно открыл канал связи без записанного согласия. */
  override?: string;
  draft?: SiteDraft | null;
}

const HISTORY_LIMIT = 500;

export function createClient(lead: Lead, id: string, now: string): Client {
  return {
    id, createdAt: now, updatedAt: now, stage: 'new', notes: '', nextDate: null, nextText: '', doNotContact: false,
    consent: null, notifiedAt: null, lead, history: [{ at: now, kind: 'saved' }], draft: null,
  };
}

/** Меняет только то, что действительно изменилось, и записывает это в историю. */
export function applyPatch(client: Client, patch: Patch, now: string): Client {
  const next: Client = { ...client };
  const history: HistoryEntry[] = [];
  const log = (kind: HistoryKind, detail?: string) => history.push({ at: now, kind, detail });

  if (patch.stage && patch.stage !== client.stage) {
    next.stage = patch.stage;
    log('stage', patch.stage);
  }
  if (patch.notes !== undefined && patch.notes !== client.notes) {
    next.notes = patch.notes;
    log('notes');
  }
  const date = patch.nextDate === undefined ? client.nextDate : patch.nextDate;
  const text = patch.nextText ?? client.nextText;
  if (date !== client.nextDate || text !== client.nextText) {
    next.nextDate = date;
    next.nextText = text;
    log('next', [date, text].filter(Boolean).join(' · '));
  }
  if (patch.doNotContact !== undefined && patch.doNotContact !== client.doNotContact) {
    next.doNotContact = patch.doNotContact;
    log(patch.doNotContact ? 'dncOn' : 'dncOff');
  }
  if (patch.consent !== undefined && JSON.stringify(patch.consent) !== JSON.stringify(client.consent)) {
    next.consent = patch.consent;
    if (patch.consent) log('consent', `${patch.consent.date}: ${patch.consent.how}`);
    else log('consentRemoved');
  }
  if (patch.notifiedAt !== undefined && patch.notifiedAt !== client.notifiedAt) {
    next.notifiedAt = patch.notifiedAt;
    log(patch.notifiedAt ? 'notified' : 'notifiedRemoved', patch.notifiedAt ?? undefined);
  }
  if (patch.override) log('override', patch.override);
  if (patch.draft !== undefined && JSON.stringify(patch.draft) !== JSON.stringify(client.draft)) {
    next.draft = patch.draft;
    const last = client.history.at(-1);
    // Правки черновика подряд не засоряют историю.
    if (!patch.draft) log('draftRemoved');
    else if (last?.kind !== 'draft') log('draft');
  }

  if (next.draft === client.draft && !history.length) return client;
  next.updatedAt = now;
  next.history = [...client.history, ...history].slice(-HISTORY_LIMIT);
  return next;
}

/** Дата по местному времени: «сегодня» у пользователя, а не по Гринвичу. */
export function localDate(value: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`;
}

/** Уведомить о сборе данных нужно в течение месяца: тот же день следующего месяца или его последний день. */
export function notifyBy(createdAt: string): string {
  const d = new Date(createdAt);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate();
  return localDate(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), lastDay)));
}

/** За сколько дней до срока уведомления клиент появляется на экране «Сегодня». */
export const NOTIFY_WARN_DAYS = 7;

export function todayLists(clients: Client[], today: string) {
  const [y, m, d] = today.split('-').map(Number);
  const horizon = localDate(new Date(y, m - 1, d + NOTIFY_WARN_DAYS));
  const byNext = (a: Client, b: Client) => a.nextDate!.localeCompare(b.nextDate!);
  // Отказ и «не связываться» не напоминают о следующем шаге.
  const active = clients.filter((c) => c.nextDate && c.stage !== 'rejected' && !c.doNotContact);
  return {
    overdue: active.filter((c) => c.nextDate! < today).sort(byNext),
    today: active.filter((c) => c.nextDate === today),
    notify: clients
      .filter((c) => !c.notifiedAt && notifyBy(c.createdAt) <= horizon)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}
