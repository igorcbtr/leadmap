import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo } from '@/lib/db/repo.ts';
import { renderFlyer, qrSvg, qrTarget } from '@/lib/outreach/flyer.ts';
import { createWriter } from '@/lib/outreach/gemini.ts';
import { generateText } from '@/lib/outreach/generate.ts';
import { costUsd } from '@/lib/outreach/prices.ts';
import { isUnsafe, scrub, sitePrompt, textPrompt } from '@/lib/outreach/prompt.ts';
import { templateText } from '@/lib/outreach/templates.ts';
import { LANGS, TEXT_KINDS, type Settings } from '@/lib/outreach/types.ts';
import { contact, lead } from './helpers.ts';

const sender = { name: 'Тестовый Автор', phone: '+373 00 111 222', email: 'author@example.com', link: 'https://portfolio.example/' };
const settings: Settings = { sender, aiLimitUsd: 1 };

const business = lead({
  name: 'Salon Aurora +373 (22) 12-34-56 hello@aurora.example',
  phones: [contact('+373 00 999 888')],
  emails: [contact('owner@aurora-secret.example')],
  address: { street: 'str. Secretă 5', locality: 'Chișinău', region: null, postcode: 'MD-2001', country: 'MD' },
});

describe('что уходит в Gemini', () => {
  const sent = () => [...TEXT_KINDS.map((k) => textPrompt(business, k, 'ru')), sitePrompt(business, 'ro')].map((p) => p.system + p.input).join('\n');
  it('только название, вид деятельности и город', () => {
    expect(JSON.parse(textPrompt(business, 'message', 'ru').input)).toEqual({ business_name: 'Salon Aurora', business_type: 'beauty salon', city: 'Chișinău' });
    for (const secret of ['999', '12-34', '@', 'aurora.example', 'secret', 'Secret', 'MD-2001', 'Тестовый', '111 222', 'portfolio']) expect(sent()).not.toContain(secret);
  });
  it.each([
    ['Мастер 069123456', 'Мастер'],
    ['Мастер (022) 12 34 56', 'Мастер'],
    ['Мастер +7.701.000.00.00', 'Мастер'],
    ['Пиши ivan@пошта.укр сюда', 'Пиши сюда'],
    ['Cafe @cafe_bot https://cafe.example/menu', 'Cafe'],
    ['Типография «Оттиск 9» 24/7', 'Типография «Оттиск 9» 24/7'],
    ['A\n\u202eB', 'A B'],
  ])('%j чистится до %j', (input, output) => {
    expect(scrub(input)).toBe(output);
  });
});

describe('проверка ответа', () => {
  it.each(['У вас нет сайта', 'У вашего салона нет своего сайта', 'Сайта у вас нет', 'Nu aveți un site', 'You do not have a website', 'Гарантируем рост', 'Пишите на a@b.example', 'Звоните +373 22 123456', 'см. https://x.example'])(
    'отклоняется: %s',
    (text) => expect(isUnsafe([text])).toBe(true),
  );
  it('допустимый текст проходит, строгая проверка ловит выдумки на сайте', () => {
    expect(isUnsafe(['Я не нашёл отдельного сайта. Покажу черновик.'])).toBe(false);
    for (const text of ['10 лет на рынке', 'Отзывы клиентов', 'Стрижка 200 лей', 'Лицензия есть', 'от $20']) expect(isUnsafe([text], true)).toBe(true);
    expect(isUnsafe(['Лейка и полив'], true)).toBe(false);
  });
});

describe('шаблоны', () => {
  it.each(LANGS)('%s: все виды, подпись и никаких «у вас нет сайта»', (lang) => {
    for (const status of ['UNKNOWN', 'SOCIAL_ONLY', 'LIKELY_NO_SITE', 'SITE_BROKEN', 'HAS_SITE'] as const) {
      for (const kind of TEXT_KINDS) {
        const text = templateText({ ...business, name: 'Salon Aurora', status }, kind, lang, sender);
        expect(isUnsafe([text.headline])).toBe(false);
        expect(text.body).not.toMatch(/undefined|\[object/);
        if (kind === 'message' || kind === 'reply') expect(text.body).toContain('author@example.com');
      }
    }
    expect(templateText({ ...business, status: 'UNKNOWN' }, 'message', lang, sender).body).toMatch(/отдельного сайта|site separat|separate website/);
  });
});

describe('кавычки', () => {
  it('не добавляются к названию со своими кавычками', () => {
    expect(templateText(lead({ name: 'Салон «Роза»' }), 'message', 'ru', sender).headline).toBe('Сайт для Салон «Роза»');
    expect(templateText(lead({ name: 'Aurora' }), 'message', 'ro', sender).headline).toBe('Un site pentru „Aurora”');
  });
});

describe('листовка', () => {
  it('QR ведёт на сайт, телефон или почту; разметка экранирована и без скриптов', () => {
    expect(qrTarget(sender)).toBe('https://portfolio.example/');
    expect(qrTarget({ ...sender, link: '' })).toBe('tel:+37300111222');
    expect(qrTarget({ ...sender, link: 'javascript:1', phone: '' })).toBe('mailto:author@example.com');
    expect(qrTarget({ name: '', phone: '', email: '', link: '' })).toBeNull();
    expect(qrSvg('https://portfolio.example/')).toMatch(/^<svg .*<path d="M/);
    const html = renderFlyer({ headline: '<script>alert(1)</script>', body: '<img src=x onerror=1>' }, sender, 'ru');
    expect(html).not.toMatch(/<script|<img/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain("default-src 'none'");
  });
});

describe('цены', () => {
  it('меняются с 2027 года, неизвестная модель считается по дорогой', () => {
    expect(costUsd('gemini-3.8-flash', '2026-12-31', 1e6, 1e6)).toBeCloseTo(4.5);
    expect(costUsd('gemini-3.8-flash', '2027-01-01', 1e6, 1e6)).toBeCloseTo(9);
    expect(costUsd('что-то', '2026-12-01', 1e6, 0)).toBeCloseTo(1.5);
  });
});

describe('Gemini через настоящий SDK и поддельный сервер', () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  type Reply = { status?: number; body?: unknown; hang?: boolean };
  async function setup(reply: Reply, limit = 1, model = 'gemini-3.8-flash') {
    const requests: { url: string; headers: IncomingMessage['headers']; body: Record<string, unknown> }[] = [];
    server = createServer((req, res) => {
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        requests.push({ url: req.url!, headers: req.headers, body: JSON.parse(data) });
        if (reply.hang) return;
        res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(reply.body ?? { error: { code: reply.status, message: 'fail' } }));
      });
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const repo = createRepo(openDatabase(':memory:'));
    const writer = createWriter({
      apiKey: 'fake-key-for-tests', model, repo, timeoutMs: 400,
      baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      now: () => new Date('2026-12-28T10:00:00Z'),
    });
    const run = () => generateText(writer, { lead: business, kind: 'message', lang: 'ru', settings: { sender, aiLimitUsd: limit }, useAi: true, ui: 'ru' });
    return { requests, repo, writer, run };
  }
  const interaction = (text: string, status = 'completed') => ({
    body: {
      id: 'i1', status, model: 'gemini-3.8-flash', created: '2026-12-28T10:00:00Z', updated: '2026-12-28T10:00:00Z',
      steps: [{ type: 'model_output', content: [{ type: 'text', text }] }],
      usage: { total_input_tokens: 1000, total_output_tokens: 200, total_thought_tokens: 100 },
    },
  });

  it('удачный ответ: текст, подпись добавляет приложение, расход записан с размышлениями', async () => {
    const { requests, repo, run } = await setup(interaction(JSON.stringify({ headline: 'Привет', body: 'Я не нашёл отдельного сайта.' })));
    const text = await run();
    expect(text).toMatchObject({ source: 'gemini', headline: 'Привет' });
    expect(text.body).toContain('author@example.com');
    expect(repo.spent('2026-12')).toBeCloseTo((1000 * 0.75 + 300 * 3.75) / 1e6, 10);

    expect(requests).toHaveLength(1);
    const [{ url, headers, body }] = requests;
    expect(url).toContain('/interactions');
    expect(url).not.toContain('fake-key');
    expect(headers['x-goog-api-key']).toBe('fake-key-for-tests');
    expect(body).toMatchObject({ model: 'gemini-3.8-flash', store: false, response_format: { mime_type: 'application/json' } });
    const raw = JSON.stringify(body);
    for (const secret of ['999', 'aurora.example', 'secret', 'Secret', 'Тестовый', 'author@', '111 222', 'fake-key']) expect(raw).not.toContain(secret);
  });

  it.each([
    ['429', { status: 429 }, /429/],
    ['500', { status: 500 }, /связаться/],
    ['таймаут', { hang: true }, /вовремя/],
    ['не тот JSON', interaction('{"headline":1}'), /проверку/],
    ['не JSON', interaction('извините'), /проверку/],
    ['отказ', interaction('', 'failed'), /не стал/],
    ['«у вас нет сайта»', interaction(JSON.stringify({ headline: 'x', body: 'У вас нет сайта' })), /проверку/],
  ])('%s: шаблон и понятное сообщение, без повторов', async (_name, reply, notice) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { requests, run } = await setup(reply as Reply);
    const text = await run();
    expect(text.source).toBe('template');
    expect(text.notice).toMatch(notice);
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain('fake-key');
    log.mockRestore();
  });

  it('предел расходов: запрос не отправляется', async () => {
    const { requests, run } = await setup(interaction('{}'), 0.001);
    expect((await run()).notice).toMatch(/предел/);
    expect(requests).toHaveLength(0);
  });

  it('без ключа и для бизнеса с сайтом работает шаблон', async () => {
    const repo = createRepo(openDatabase(':memory:'));
    const writer = createWriter({ apiKey: '', model: 'gemini-3.8-flash', repo });
    expect(writer.status().available).toBe(false);
    expect((await generateText(writer, { lead: business, kind: 'flyer', lang: 'en', settings, useAi: true, ui: 'ru' })).notice).toMatch(/Ключ/);
    const has = await generateText(writer, { lead: { ...business, status: 'HAS_SITE' }, kind: 'message', lang: 'ru', settings, useAi: true, ui: 'ru' });
    expect(has).toMatchObject({ source: 'template', notice: expect.stringMatching(/есть сайт/) });
  });
});
