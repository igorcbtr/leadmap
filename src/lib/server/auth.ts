// Пароль: scrypt с солью. Сессия: случайный токен, в базе только его хэш.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Repo } from '../db/repo.ts';

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

export const SESSION_DAYS = 30;
export const MIN_PASSWORD = 8;
export const MAX_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60_000;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt, 64)).toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export function createSession(repo: Repo): string {
  const token = randomBytes(32).toString('base64url');
  repo.addSession(tokenHash(token), Date.now() + SESSION_DAYS * 86_400_000);
  return token;
}

export const isSessionValid = (repo: Repo, token: string | undefined) => !!token && repo.hasSession(tokenHash(token));
export const endSession = (repo: Repo, token: string) => repo.deleteSession(tokenHash(token));

export const hasPassword = (repo: Repo) => repo.getMeta('password') !== null;

export async function setupPassword(repo: Repo, password: string): Promise<boolean> {
  return repo.insertMeta('password', await hashPassword(password));
}

export type LoginResult = { ok: true } | { ok: false; lockedMinutes: number | null };

/** Ограничение попыток: пять неверных подряд блокируют вход на 15 минут. Счётчик переживает перезапуск. */
export async function login(repo: Repo, password: string, now = Date.now()): Promise<LoginResult> {
  const state = JSON.parse(repo.getMeta('login_attempts') ?? '{"count":0,"until":0}') as { count: number; until: number };
  if (state.until > now) return { ok: false, lockedMinutes: Math.ceil((state.until - now) / 60_000) };
  // Попытка засчитывается до медленной проверки, чтобы параллельные запросы не обошли предел.
  const count = state.count + 1;
  const until = count >= MAX_ATTEMPTS ? now + LOCK_MS : 0;
  repo.setMeta('login_attempts', JSON.stringify({ count: until ? 0 : count, until }));
  const stored = repo.getMeta('password');
  if (stored && (await verifyPassword(password, stored))) {
    repo.setMeta('login_attempts', '{"count":0,"until":0}');
    return { ok: true };
  }
  return { ok: false, lockedMinutes: until ? Math.ceil(LOCK_MS / 60_000) : null };
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/i;

/**
 * Запрос пришёл с этого компьютера и по локальному имени. Проверка Host защищает и от подмены DNS
 * чужой страницей; x-forwarded-for сервер Next заполняет адресом соединения.
 */
export function isLocalRequest(headers: Headers): boolean {
  if (!LOCAL_HOST.test(headers.get('host') ?? '')) return false;
  const forwarded = headers.get('x-forwarded-for');
  return !forwarded || forwarded.split(',').every((ip) => LOOPBACK.test(ip.trim()));
}

/** Изменяющий запрос должен идти со своей же страницы. */
export function isSameOrigin(headers: Headers): boolean {
  const site = headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const origin = headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === headers.get('host');
  } catch {
    return false;
  }
}
