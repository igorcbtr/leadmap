// Выгрузка сохранённых клиентов. Разделитель «;» и BOM: так Excel в русской и румынской локали открывает без настроек.
import { dict } from '../i18n/index.ts';
import type { UiLang } from '../i18n/lang.ts';
import { categoryLabel } from '../leads/categories.ts';
import { notifyBy, type Client } from './model.ts';

/** Ячейка, начинающаяся так, может выполниться как формула. */
const FORMULA = /^[=+\-@\t\r\n]/;

export function csvCell(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(clients: Client[], lang: UiLang): string {
  const t = dict(lang);
  const rows = clients.map((c) => {
    const { lead } = c;
    const join = (items: { value: string }[]) => items.map((i) => i.value).join(', ');
    const a = lead.address;
    return [
      lead.name,
      categoryLabel(lead.category, lead.basicCategory, lead.categoryGroup, lang),
      t.crm.stages[c.stage],
      join(lead.phones),
      join(lead.emails),
      join([...lead.websites, ...lead.socials]),
      [a.street, a.locality, a.region, a.postcode, a.country].filter(Boolean).join(', '),
      t.status[lead.status],
      c.nextDate ?? '',
      c.nextText,
      c.notes,
      c.doNotContact ? t.crm.yes : '',
      c.consent ? `${c.consent.date}: ${c.consent.how}` : '',
      c.notifiedAt ?? '',
      c.notifiedAt ? '' : notifyBy(c.createdAt),
      c.createdAt.slice(0, 10),
      lead.sources.join(', '),
    ];
  });
  return `\ufeff${[t.crm.csvColumns, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`;
}
