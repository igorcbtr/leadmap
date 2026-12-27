import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FILTERS, filterLeads } from '@/lib/leads/filter.ts';
import { DEMO_AREAS, DEMO_PLACES, demoGeocode, demoSearch } from '@/lib/sources/demo.ts';

describe('демо', () => {
  it('около 60 бизнесов без настоящих контактов и без запросов наружу', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = demoSearch(DEMO_AREAS[0]);
    expect(DEMO_PLACES).toHaveLength(60);
    expect(result.total).toBe(60);
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const p of DEMO_PLACES) {
      for (const phone of p.phones) expect(phone.value).toMatch(/^\+373 00 /);
      for (const email of p.emails) expect(email.value).toMatch(/(@example\.com|\.example)$/);
    }
  });
  it('показывает все статусы, кроме ручного, и скрытые категории', () => {
    const { leads } = demoSearch(DEMO_AREAS[0]);
    const statuses = new Set(leads!.map((l) => l.status));
    for (const s of ['HAS_SITE', 'SOCIAL_ONLY', 'SITE_BROKEN', 'UNKNOWN', 'LIKELY_NO_SITE']) expect(statuses).toContain(s);
    const hidden = new Set(leads!.flatMap((l) => l.hidden));
    expect([...hidden].sort()).toEqual(['chain', 'government', 'nonbusiness']);
    expect(filterLeads(leads!, DEFAULT_FILTERS).length).toBeGreaterThan(30);
  });
  it('находит город и район', () => {
    expect(demoGeocode('Кишинёв').map((a) => a.id)).toEqual(['demo/city']);
    expect(demoGeocode('Ботаника, Кишинев').map((a) => a.id)).toEqual(['demo/botanica']);
    expect(demoGeocode('Лондон')).toEqual([]);
  });
});
