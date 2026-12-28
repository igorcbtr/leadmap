// Что лежит в демо при первом открытии: выдуманные клиенты на разных этапах с готовыми текстами и черновиками.
// Даты считаются от сегодняшнего дня, поэтому на «Сегодня» всегда есть что показать.
import { applyPatch, createClient, localDate, type Client, type Patch, type Stage } from '../crm/model.ts';
import type { UiLang } from '../i18n/lang.ts';
import { templateText } from '../outreach/templates.ts';
import { DEFAULT_SETTINGS, type Settings, type TextKind } from '../outreach/types.ts';
import { templateDraft } from '../site/content.ts';
import { DEMO_AREAS, demoSearch } from '../sources/demo.ts';

interface Sample {
  /** Название выдуманного бизнеса из sources/demo.ts. */
  name: string;
  stage: Stage;
  savedDaysAgo: number;
  notes: Record<UiLang, string>;
  /** Следующий шаг: через сколько дней (отрицательное число: просрочен). */
  next?: { inDays: number; text: Record<UiLang, string> };
  consent?: { daysAgo: number; how: Record<UiLang, string> };
  text?: TextKind;
  draft?: boolean;
  notified?: boolean;
  doNotContact?: boolean;
}

const SAMPLES: Sample[] = [
  {
    name: 'Spa Izvor Lin',
    stage: 'new',
    savedDaysAgo: 26,
    notes: {
      ru: 'Только страница-визитка на платформе. Зайти и спросить, кто у них решает про сайт.',
      en: 'Only a link page on a platform. Drop in and ask who decides about a website.',
    },
    draft: true,
  },
  {
    name: 'Кафе «Тёплый подоконник»',
    stage: 'contacted',
    savedDaysAgo: 9,
    notes: {
      ru: 'Хозяйка просила написать: меню хотят показывать не только в соцсети.',
      en: 'The owner asked me to write: they want the menu somewhere besides social media.',
    },
    next: { inDays: 0, text: { ru: 'Перезвонить после 15:00', en: 'Call back after 3 pm' } },
    consent: { daysAgo: 8, how: { ru: 'зашёл в кафе, разрешили написать', en: 'dropped in, they agreed to a message' } },
    text: 'message',
  },
  {
    name: 'Автосервис «Гаечный ключик»',
    stage: 'replied',
    savedDaysAgo: 15,
    notes: {
      ru: 'Спрашивали про цену и срок. Нужна запись по телефону крупной кнопкой.',
      en: 'They asked about price and timing. They need a large “call to book” button.',
    },
    next: { inDays: -2, text: { ru: 'Отправить черновик сайта', en: 'Send the website draft' } },
    consent: { daysAgo: 12, how: { ru: 'сами написали и попросили ответить', en: 'they wrote first and asked for a reply' } },
    text: 'reply',
    draft: true,
    notified: true,
  },
  {
    name: 'Florăria Bujorel',
    stage: 'deal',
    savedDaysAgo: 24,
    notes: {
      ru: 'Договорились. Фотографии букетов пришлют сами.',
      en: 'Agreed. They will send photos of the bouquets themselves.',
    },
    next: { inDays: 5, text: { ru: 'Забрать фотографии', en: 'Collect the photos' } },
    consent: { daysAgo: 20, how: { ru: 'по телефону', en: 'over the phone' } },
    draft: true,
    notified: true,
  },
  {
    name: 'Хостел «Ночной трамвай»',
    stage: 'rejected',
    savedDaysAgo: 18,
    notes: { ru: 'Сайт не нужен, просили не беспокоить.', en: 'No website wanted; they asked not to be bothered.' },
    notified: true,
    doNotContact: true,
  },
];

/** Клиент, которого предлагает открыть вводная подсказка. */
export const EXAMPLE_CLIENT = 'demo-client-3';

const SENDER: Record<UiLang, Settings['sender']> = {
  ru: { name: 'Алекс Пример', phone: '+373 00 000 000', email: 'alex@example.com', link: 'https://portfolio.example/' },
  en: { name: 'Alex Example', phone: '+373 00 000 000', email: 'alex@example.com', link: 'https://portfolio.example/' },
};

export function demoSeed(lang: UiLang, now: Date): { clients: Client[]; settings: Settings } {
  const leads = demoSearch(DEMO_AREAS[0]).leads!;
  const settings: Settings = { ...DEFAULT_SETTINGS, sender: SENDER[lang] };
  const at = (days: number) => new Date(now.getTime() + days * 86_400_000);
  const clients = SAMPLES.map((sample, i) => {
    const lead = leads.find((l) => l.name === sample.name)!;
    const saved = at(-sample.savedDaysAgo).toISOString();
    const later = at(-Math.max(0, sample.savedDaysAgo - 3)).toISOString();
    const patch = (client: Client, change: Patch) => applyPatch(client, change, later);
    let client = createClient(lead, `demo-client-${i + 1}`, saved);
    client = patch(client, {
      stage: sample.stage,
      notes: sample.notes[lang],
      nextDate: sample.next ? localDate(at(sample.next.inDays)) : null,
      nextText: sample.next?.text[lang] ?? '',
      consent: sample.consent ? { date: localDate(at(-sample.consent.daysAgo)), how: sample.consent.how[lang] } : null,
      notifiedAt: sample.notified ? localDate(new Date(later)) : null,
      doNotContact: sample.doNotContact ?? false,
    });
    if (sample.draft) client = patch(client, { newDraft: templateDraft(lead, lang) });
    if (sample.text) {
      const { headline, body, source } = templateText(lead, sample.text, lang, settings.sender);
      client = patch(client, { newText: { kind: sample.text, lang, headline, body, source } });
    }
    return client;
  });
  return { clients, settings };
}
