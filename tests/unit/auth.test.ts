import { describe, expect, it } from 'vitest';
import { openDatabase } from '@/lib/db/index.ts';
import { createRepo } from '@/lib/db/repo.ts';
import { createSession, endSession, hashPassword, isLocalRequest, isSameOrigin, isSessionValid, login, setupPassword } from '@/lib/server/auth.ts';

const repo = () => createRepo(openDatabase(':memory:'));
const headers = (h: Record<string, string>) => new Headers(h);

describe('вход', () => {
  it('в базе только хэш, пароль задаётся один раз', async () => {
    const r = repo();
    expect(await setupPassword(r, 'test-password-1')).toBe(true);
    expect(await setupPassword(r, 'test-password-2')).toBe(false);
    expect(r.getMeta('password')).not.toContain('test-password');
    expect(await hashPassword('x')).not.toBe(await hashPassword('x'));
    expect(await login(r, 'test-password-1')).toEqual({ ok: true });
  });
  it('после пяти ошибок вход заблокирован на время, даже с верным паролем', async () => {
    const r = repo();
    await setupPassword(r, 'test-password-1');
    const now = Date.now();
    for (let i = 0; i < 5; i++) expect((await login(r, 'wrong', now)).ok).toBe(false);
    expect(await login(r, 'test-password-1', now + 60_000)).toEqual({ ok: false, lockedMinutes: 14 });
    expect(await login(r, 'test-password-1', now + 16 * 60_000)).toEqual({ ok: true });
  });
  it('параллельные попытки не обходят предел', async () => {
    const r = repo();
    await setupPassword(r, 'test-password-1');
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => login(r, i === 19 ? 'test-password-1' : 'wrong')));
    expect(results.at(-1)!.ok).toBe(false);
  });
  it('сессия действует до выхода', () => {
    const r = repo();
    const token = createSession(r);
    expect(isSessionValid(r, token)).toBe(true);
    expect(isSessionValid(r, 'other')).toBe(false);
    endSession(r, token);
    expect(isSessionValid(r, token)).toBe(false);
  });
  it('только с этого компьютера', () => {
    expect(isLocalRequest(headers({ host: '127.0.0.1:3000' }))).toBe(true);
    expect(isLocalRequest(headers({ host: 'localhost:3000', 'x-forwarded-for': '::ffff:127.0.0.1' }))).toBe(true);
    expect(isLocalRequest(headers({ host: 'evil.example' }))).toBe(false);
    expect(isLocalRequest(headers({ host: 'localhost.evil.example' }))).toBe(false);
    expect(isLocalRequest(headers({ host: 'localhost:3000', 'x-forwarded-for': '192.168.1.5' }))).toBe(false);
  });
  it('чужая страница не может менять данные', () => {
    expect(isSameOrigin(headers({ host: 'a:1', origin: 'http://a:1' }))).toBe(true);
    expect(isSameOrigin(headers({ host: 'a:1', origin: 'http://a:2' }))).toBe(false);
    expect(isSameOrigin(headers({ host: 'a:1', 'sec-fetch-site': 'cross-site' }))).toBe(false);
  });
});
