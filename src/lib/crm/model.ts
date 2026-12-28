// Клиент и всё, что с ним происходит. Чистые функции: ими пользуются и сервер, и демо в браузере.
import type { Lang, TextKind } from '../outreach/types.ts';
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
  | 'override' | 'notified' | 'notifiedRemoved' | 'draft' | 'draftRemoved' | 'text';

export interface SavedText {
  headline: string;
  body: string;
  source: 'template' | 'gemini';
}

export interface TextEntry extends SavedText {
  /** Пользователь правил этот вариант или сам его вернул: новый не должен вытеснить его бесследно. */
  edited: boolean;
  /** Вариант, который можно вернуть. */
  prev?: SavedText;
}

export interface TextRef {
  kind: TextKind;
  lang: Lang;
}

export const textKey = ({ kind, lang }: TextRef) => `${kind}:${lang}`;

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
  // Поля ниже появились позже: в старых записях их нет.
  prevDraft?: SiteDraft | null;
  /** false: черновик только что создан и руками не менялся. */
  draftEdited?: boolean;
  /** Последний текст каждого вида и языка. Ключ: textKey. */
  texts?: Record<string, TextEntry>;
  /** Какой текст показать при открытии. */
  lastText?: TextRef;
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
  /** Правка черновика руками. */
  draft?: SiteDraft | null;
  /** Новый черновик из шаблона или от Gemini: прежний остаётся для возврата. */
  newDraft?: SiteDraft;
  restoreDraft?: true;
  /** Правка сохранённого текста руками. */
  text?: TextRef & { headline: string; body: string };
  newText?: TextRef & SavedText;
  restoreText?: TextRef;
}

const HISTORY_LIMIT = 500;

/**
 * Время нового изменения: строго позже прежнего, даже в ту же миллисекунду или при переведённых назад часах.
 * По нему экран отличает свежий ответ сервера от запоздавшего.
 */
export function stampAfter(previous: string, now: string): string {
  return Date.parse(now) > Date.parse(previous) ? now : new Date(Date.parse(previous) + 1).toISOString();
}

/** Из двух версий клиента более свежая. */
export function newer(old: Client | undefined, next: Client): Client {
  return old && Date.parse(old.updatedAt) > Date.parse(next.updatedAt) ? old : next;
}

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
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  /** Правки черновика и текстов подряд не засоряют историю. */
  const logOnce = (kind: HistoryKind) => {
    if (client.history.at(-1)?.kind !== kind) log(kind);
  };
  let changed = false;

  if (patch.draft !== undefined && !same(patch.draft, client.draft)) {
    next.draft = patch.draft;
    next.draftEdited = true;
    changed = true;
    if (patch.draft) logOnce('draft');
    else log('draftRemoved');
  }
  if (patch.newDraft && !same(patch.newDraft, client.draft)) {
    // Правленый вариант важнее непросмотренного: несколько «заново» подряд его не вытесняют.
    if (client.draft && (client.draftEdited !== false || !client.prevDraft)) next.prevDraft = client.draft;
    next.draft = patch.newDraft;
    next.draftEdited = false;
    changed = true;
    logOnce('draft');
  }
  if (patch.restoreDraft && client.prevDraft) {
    next.draft = client.prevDraft;
    next.prevDraft = client.draft;
    next.draftEdited = true;
    changed = true;
    logOnce('draft');
  }

  const setText = (ref: TextRef, entry: TextEntry) => {
    next.texts = { ...client.texts, [textKey(ref)]: entry };
    next.lastText = { kind: ref.kind, lang: ref.lang };
    changed = true;
    logOnce('text');
  };
  if (patch.text) {
    const old = client.texts?.[textKey(patch.text)];
    const { headline, body } = patch.text;
    if (old && (old.headline !== headline || old.body !== body)) setText(patch.text, { ...old, headline, body, edited: true });
  }
  if (patch.newText) {
    const old = client.texts?.[textKey(patch.newText)];
    const { headline, body, source } = patch.newText;
    const keep = old && (old.edited || !old.prev) ? { headline: old.headline, body: old.body, source: old.source } : old?.prev;
    setText(patch.newText, { headline, body, source, edited: false, prev: keep });
  }
  if (patch.restoreText) {
    const old = client.texts?.[textKey(patch.restoreText)];
    if (old?.prev) {
      const { prev, headline, body, source } = old;
      setText(patch.restoreText, { ...prev, edited: true, prev: { headline, body, source } });
    }
  }

  if (!changed && !history.length) return client;
  next.updatedAt = stampAfter(client.updatedAt, now);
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
