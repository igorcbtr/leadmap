import { describe, expect, it } from 'vitest';
import { ru } from '@/lib/i18n/ru.ts';
import { categoryLabel } from '@/lib/leads/categories.ts';
import { EMPTY_HISTORY, evaluate, evaluateAll } from '@/lib/leads/evaluate.ts';
import { DEFAULT_FILTERS, filterLeads } from '@/lib/leads/filter.ts';
import type { Place } from '@/lib/types.ts';
import { contact, lead, place } from './helpers.ts';

describe('score', () => {
  it('балл равен сумме причин и лежит в 0..100', () => {
    const best = lead({ phones: [contact('+373 22 123456')], emails: [contact('a@gmail.com')], socials: [contact('https://instagram.com/a')] });
    expect(best.score).toBe(Math.min(100, best.reasons.reduce((s, r) => s + r.delta, 0)));
    expect(best.score).toBeGreaterThan(lead().score);
    for (const reason of best.reasons) expect((ru.score as Record<string, string>)[reason.code]).toBeTruthy();
  });
  it('салоны и стоматологии выше прочих', () => {
    expect(lead().score).toBeGreaterThan(lead({ category: 'convenience_store', basicCategory: null }).score);
  });
  it('с сайтом балл низкий', () => {
    expect(lead({ websites: [contact('a.example')], phones: [contact('+37322123456')] }).score).toBeLessThanOrEqual(15);
  });
  it('госучреждения, не бизнес, бренды и закрытые скрыты по умолчанию и возвращаются фильтром', () => {
    const cases = [
      { patch: { category: 'government_office', basicCategory: null }, reason: 'government' },
      { patch: { category: 'college_university', basicCategory: null }, reason: 'government' },
      { patch: { category: 'park', basicCategory: null }, reason: 'nonbusiness' },
      { patch: { brand: 'Toby’s' }, reason: 'chain' },
      { patch: { operatingStatus: 'permanently_closed' }, reason: 'closed' },
    ] as const;
    for (const { patch, reason } of cases) {
      const l = lead(patch);
      expect(l.hidden).toContain(reason);
      expect(filterLeads([l], DEFAULT_FILTERS)).toHaveLength(0);
      expect(filterLeads([l], { ...DEFAULT_FILTERS, showHidden: [...l.hidden] })).toHaveLength(1);
    }
  });
  const points = (name: string, over: Partial<Place>[] = [{}, {}, {}]) =>
    over.map((o, i) => place({ id: `p${i}`, name, category: 'grocery_store', lat: 47 + i / 100, ...o }));
  const chained = (list: Place[]) => evaluateAll(list, EMPTY_HISTORY).filter((l) => l.hidden.includes('chain')).length;

  it('сеть по названию: нужен бренд, общий телефон или страница', () => {
    expect(chained(points('Laminta', [{ brand: 'Laminta' }, {}, {}]))).toBe(3);
    const shared = { phones: [contact('+37322000000')] };
    expect(chained(points('Zorilor', [shared, shared, shared]))).toBe(3);
    expect(chained(points('Zorilor', [shared, shared, {}]))).toBe(0);
    // Две точки не сеть; остаётся скрытой только запись с брендом.
    expect(chained(points('Laminta', [{ brand: 'Laminta' }, {}]))).toBe(1);
  });
  it('без второго признака: одна категория и название из двух своих слов', () => {
    expect(chained(points('Vesta Discounter'))).toBe(3);
    expect(chained(points('Vesta Discounter', [{}, {}, { category: 'pharmacy' }]))).toBe(0);
    for (const name of ['Miradis', 'Muza', 'Levant', 'Salon Dorina']) expect(chained(points(name))).toBe(0);
  });
  it('описательное название не сеть, даже с общим телефоном', () => {
    const shared = { phones: [contact('+37322000000')] };
    for (const name of ['Spălătorie auto', 'Epilare cu ceară, sugaring', 'Draperii', 'Taxi']) {
      expect(chained(points(name, [shared, shared, shared]))).toBe(0);
    }
  });
  it('отметка «закрыто» обнуляет балл, отметка на дубле тоже действует', () => {
    const history = { checks: new Map(), marks: new Map([['old', { mark: 'closed' as const, url: null, at: '2026-12-01' }]]) };
    const l = evaluate(place({ aliases: ['old'] }), history, new Set());
    expect([l.score, l.hidden.includes('closed')]).toEqual([0, true]);
  });
});

describe('фильтры и подписи', () => {
  const list = [lead({ id: 'a', name: 'Зелёный кот', phones: [contact('+37322000000')] }), lead({ id: 'b', websites: [contact('a.example')] })];
  it('по умолчанию бизнесы с сайтом не показаны', () => expect(filterLeads(list, DEFAULT_FILTERS).map((l) => l.id)).toEqual(['a']));
  it('телефон, почта, балл, категория и текст', () => {
    const f = (patch: object) => filterLeads(list, { ...DEFAULT_FILTERS, ...patch }).length;
    expect(f({ phone: true })).toBe(1);
    expect(f({ email: true })).toBe(0);
    expect(f({ minScore: 100 })).toBe(0);
    expect(f({ category: 'c:beauty_salon' })).toBe(1);
    expect(f({ category: 'g:shopping' })).toBe(0);
    expect(f({ text: 'зеленый' })).toBe(1);
  });
  it('неизвестная категория читается', () => {
    expect(categoryLabel('beauty_salon', null, null, 'ru')).toBe('Салон красоты');
    expect(categoryLabel('very_new_thing', null, 'shopping', 'ru')).toBe('Магазины: very new thing');
    expect(categoryLabel(null, null, null, 'ru')).toBe('Вид деятельности не указан');
  });
});
