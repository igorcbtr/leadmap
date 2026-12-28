import { describe, expect, it } from 'vitest';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo } from '@/lib/db/repo.ts';
import { createWriter } from '@/lib/outreach/gemini.ts';
import { isUnsafe } from '@/lib/outreach/prompt.ts';
import { DEFAULT_SETTINGS, LANGS } from '@/lib/outreach/types.ts';
import { templateDraft } from '@/lib/site/content.ts';
import { generateDraft } from '@/lib/site/generate.ts';
import { contrast, DEFAULT_PALETTE, PALETTES } from '@/lib/site/palette.ts';
import { renderSite, siteFileName } from '@/lib/site/render.ts';
import { SITE_TEMPLATES, siteContent, siteDraft } from '@/lib/site/schema.ts';
import { contact, lead } from './helpers.ts';

const business = lead({
  name: 'Salon "<Aurora>" & Co',
  phones: [contact('+373 (22) 12-34-56'), contact('javascript:alert(1)')],
  emails: [contact('hi@aurora.example'), contact('a@b.example?bcc=x@y.example')],
  socials: [contact('http://instagram.com/aurora'), contact('javascript:alert(1)'), contact('data:text/html,x')],
  websites: [contact('http://taplink.cc/aurora')],
});

describe('черновик сайта', () => {
  it.each(SITE_TEMPLATES)('%s: пометка, noindex, экранирование, только tel:, mailto: и https:', (template) => {
    for (const lang of LANGS) {
      const draft = { ...templateDraft(business, lang, template), about: '</p><script>alert(1)</script>' };
      expect(siteDraft.safeParse(draft).success).toBe(true);
      const html = renderSite(draft, business);
      expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
      expect(html).toContain("default-src 'none'");
      expect(html).toMatch(/Неофициальный концепт|Concept neoficial|Unofficial concept/);
      expect(html).not.toMatch(/<script|<link|<img|<iframe|@import|url\(|javascript:alert\(1\)"|<Aurora>/);
      const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
      expect(new Set(hrefs.map((h) => h.split(':')[0]))).toEqual(new Set(['tel', 'mailto', 'https']));
      expect([...html.matchAll(/\ssrc=/g)]).toHaveLength(0);
    }
  });
  it('шаблоны разметки действительно разные', () => {
    const pages = SITE_TEMPLATES.map((t) => renderSite(templateDraft(business, 'ru', t), business));
    expect(new Set(pages.map((p) => p.split('<body>')[1])).size).toBe(3);
    expect(new Set(pages.map((p) => p.match(/<style>([\s\S]*)<\/style>/)![1])).size).toBe(3);
  });
  it('в заготовках нет выдуманных цен, отзывов и стажа', () => {
    for (const lang of LANGS) {
      for (const group of [null, ...Object.keys(PALETTES)]) {
        const d = templateDraft(lead({ categoryGroup: group }), lang);
        expect(isUnsafe([d.headline, d.about, d.cta, ...d.services.flatMap((s) => [s.title, s.text])], true)).toBe(false);
      }
    }
  });
  it.each(Object.entries({ ...PALETTES, default: DEFAULT_PALETTE }))('%s: контраст не ниже 4,5', (_name, p) => {
    for (const [a, b] of [[p.text, p.bg], [p.text, p.surface], [p.muted, p.bg], [p.muted, p.surface], [p.accent, p.bg], [p.accent, p.surface], [p.onAccent, p.accent], [p.heroText, p.heroBg]]) {
      expect(contrast(a, b)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('схема отклоняет лишнее и слишком длинное', () => {
    const good = templateDraft(business, 'ru');
    expect(siteContent.safeParse({ ...good, headline: '' }).success).toBe(false);
    expect(siteDraft.safeParse({ ...good, template: 'x' }).success).toBe(false);
    expect(siteDraft.safeParse({ ...good, services: Array(7).fill({ title: 'a', text: '' }) }).success).toBe(false);
  });
  it('без ключа черновик из шаблона, выбранное оформление сохраняется', async () => {
    const writer = createWriter({ apiKey: '', model: 'm', repo: createRepo(openDatabase(':memory:')) });
    const { draft, notice } = await generateDraft(writer, { lead: business, lang: 'ro', settings: DEFAULT_SETTINGS, useAi: true, ui: 'ru', template: 'split' });
    expect([draft.source, draft.template, draft.lang]).toEqual(['template', 'split', 'ro']);
    expect(notice).toMatch(/Ключ/);
  });
  it.each([
    ['выдуманный стаж', '12 лет на рынке', 'template'],
    ['обычный текст', 'Рады видеть вас', 'gemini'],
  ])('ответ модели (%s)', async (_name, about, source) => {
    const writer = { write: async () => ({ ok: true, data: { headline: 'Салон', subheadline: '', about, services: [], cta: 'Позвонить' } }) };
    const result = await generateDraft(writer as never, { lead: business, lang: 'ru', settings: DEFAULT_SETTINGS, useAi: true, ui: 'ru' });
    expect(result.draft.source).toBe(source);
  });
  it('имя файла только из латиницы и цифр', () => {
    expect(siteFileName('Салон «Лунная прядь»')).toMatch(/^concept-[a-z0-9-]+\.html$/);
    expect(siteFileName('///')).toBe('concept-site.html');
  });
});
