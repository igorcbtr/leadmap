// Маршруты /api/draft и /api/texts с поддельным Gemini: что происходит с уже сделанной работой.
import { beforeEach, describe, expect, it } from 'vitest';
import { POST as draftRoute } from '@/app/api/draft/route.ts';
import { PATCH as patchRoute } from '@/app/api/clients/[id]/route.ts';
import { POST as textRoute } from '@/app/api/texts/route.ts';
import { deleteClient, patchClient } from '@/lib/crm/actions.ts';
import { applyPatch, createClient, type Client, type Patch } from '@/lib/crm/model.ts';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo, type Repo } from '@/lib/db/repo.ts';
import type { AiResult } from '@/lib/outreach/gemini.ts';
import { createSession } from '@/lib/server/auth.ts';
import { templateDraft } from '@/lib/site/content.ts';
import { lead } from './helpers.ts';

let repo: Repo;
let token: string;
/** Что «отвечает» Gemini и что происходит, пока он думает. */
let during: () => void;
let answer: AiResult<unknown>;

const writer = {
  status: () => ({ available: true, model: 'fake', spentUsd: 0 }),
  write: async () => {
    during();
    return answer;
  },
};

const call = (handler: (r: Request) => Promise<Response>, path: string, body: unknown, method = 'POST') =>
  handler(
    new Request(`http://127.0.0.1:3000${path}`, {
      method,
      headers: { host: '127.0.0.1:3000', cookie: `leadmap_session=${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
const draft = (ai = true) => call(draftRoute, '/api/draft', { clientId: 'c1', lang: 'ru', ai });
const text = (ai = true) => call(textRoute, '/api/texts', { clientId: 'c1', kind: 'message', lang: 'ru', ai });
const client = () => repo.getClient('c1') as Client;
const patch = (change: Patch) => patchClient(repo, 'c1', change)!;

const site = { headline: 'От Gemini', subheadline: '', about: '', services: [], cta: 'Позвонить' };
const mine = () => ({ ...templateDraft(lead(), 'ru'), headline: 'Мои правки' });

beforeEach(() => {
  repo = createRepo(openDatabase(':memory:'));
  (globalThis as unknown as { __leadmap: unknown }).__leadmap = { repo, writer };
  token = createSession(repo);
  repo.saveClient(createClient(lead(), 'c1', '2026-12-28T10:00:00.000Z'));
  during = () => {};
  answer = { ok: true, data: site };
});

describe('черновик', () => {
  it.each(['rate', 'timeout', 'limit', 'invalid'] as const)('1. неудача Gemini (%s) не трогает готовый черновик', async (reason) => {
    patch({ draft: mine() });
    answer = { ok: false, reason };
    const body = await (await draft()).json();
    expect(client().draft!.headline).toBe('Мои правки');
    expect(body.client.draft.headline).toBe('Мои правки');
    expect(body.notice).not.toMatch(/шаблон/i);
  });
  it('1. без черновика неудача даёт шаблон', async () => {
    answer = { ok: false, reason: 'rate' };
    await draft();
    expect(client().draft!.source).toBe('template');
  });
  it('2. прежний вариант хранится и возвращается; новые пересоздания не вытесняют ручные правки', async () => {
    patch({ draft: mine() });
    await draft();
    await draft(false);
    expect(client().draft!.headline).not.toBe('Мои правки');
    const res = await call(patchRoute, '/api/clients/c1', { restoreDraft: true }, 'PATCH');
    expect(res.status).toBe(200);
    expect(client().draft!.headline).toBe('Мои правки');
    expect(client().prevDraft).toBeTruthy();
  });
  it('2. черновик из старой записи считается правленым', async () => {
    repo.saveClient({ ...client(), draft: mine() });
    await draft();
    expect(client().prevDraft!.headline).toBe('Мои правки');
  });
  it('3. «не связываться» за время ожидания: результат не сохраняется и не отдаётся', async () => {
    during = () => patch({ doNotContact: true });
    const res = await draft();
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('От Gemini');
    expect(client().draft).toBeNull();
  });
  it('3. клиента удалили за время ожидания', async () => {
    during = () => deleteClient(repo, 'c1');
    expect((await draft()).status).toBe(404);
    expect(repo.clients()).toEqual([]);
  });
  it('3. черновик изменили за время ожидания: не затирается, об этом сказано', async () => {
    patch({ draft: mine() });
    during = () => patch({ draft: { ...mine(), headline: 'Правка во время ожидания' } });
    const body = await (await draft()).json();
    expect(client().draft!.headline).toBe('Правка во время ожидания');
    expect(body.notice).toMatch(/не сохранён/);
  });
});

describe('тексты', () => {
  const reply = { ok: true as const, data: { headline: 'Тема', body: 'Текст от Gemini' } };
  const saved = () => client().texts?.['message:ru'];
  const edit = (body: string) => patch({ text: { kind: 'message', lang: 'ru', headline: 'Тема', body } });

  it('3. «не связываться» за время ожидания', async () => {
    answer = reply;
    during = () => patch({ doNotContact: true });
    const res = await text();
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('Текст от Gemini');
    expect(saved()).toBeUndefined();
  });
  it('3. текст изменили за время ожидания: не затирается, об этом сказано', async () => {
    await text(false);
    answer = reply;
    during = () => edit('Правка во время ожидания');
    const body = await (await text()).json();
    expect(saved()!.body).toBe('Правка во время ожидания');
    expect(body.notice).toMatch(/не сохранён/);
  });
  it('5. текст и правки сохраняются у клиента', async () => {
    answer = reply;
    await text();
    expect(saved()!.body).toContain('Текст от Gemini');
    edit('Моя правка');
    expect(saved()!.body).toBe('Моя правка');
  });
  it('5. неудача Gemini не заменяет имеющийся текст', async () => {
    await text(false);
    edit('Моя правка');
    answer = { ok: false, reason: 'rate' };
    const body = await (await text()).json();
    expect(saved()!.body).toBe('Моя правка');
    expect(body.text.body).toBe('Моя правка');
    expect(body.notice).toMatch(/429/);
  });
  it('5. правленый текст можно вернуть после нового шаблона', async () => {
    await text(false);
    edit('Моя правка');
    await text(false);
    await text(false);
    await call(patchRoute, '/api/clients/c1', { restoreText: { kind: 'message', lang: 'ru' } }, 'PATCH');
    expect(saved()!.body).toBe('Моя правка');
  });
  it('5. старая запись без поля texts открывается и правится', () => {
    const old = createClient(lead(), 'old', '2026-12-28T10:00:00.000Z') as Client;
    delete old.texts;
    expect(applyPatch(old, { notes: 'x' }, old.createdAt).notes).toBe('x');
    expect(applyPatch(old, { restoreText: { kind: 'flyer', lang: 'en' } }, old.createdAt)).toBe(old);
  });
});
