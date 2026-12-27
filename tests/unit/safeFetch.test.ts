import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { judge } from '@/lib/website/probe.ts';
import { isPublicAddress, MAX_BYTES, safeFetch, type SafeFetchOptions } from '@/lib/website/safeFetch.ts';

let server: Server;
let port: number;
let requests: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    requests.push(`${req.headers.host}${req.url}`);
    const redirect = (to: string) => res.writeHead(302, { location: to }).end();
    if (req.url === '/private') return redirect('http://10.0.0.1/');
    if (req.url === '/metadata') return redirect('http://169.254.169.254/latest/meta-data/');
    if (req.url === '/loop') return redirect('/loop');
    if (req.url === '/slow') return void setTimeout(() => res.end(), 2000);
    if (req.url === '/drip') {
      res.writeHead(200, { 'content-type': 'text/html' });
      const timer = setInterval(() => res.write('x'), 50);
      return void res.on('close', () => clearInterval(timer));
    }
    if (req.url === '/file') return void res.writeHead(200, { 'content-type': 'application/zip' }).end('PK');
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(req.url === '/big' ? 'a'.repeat(MAX_BYTES * 3) : '<p>ok</p>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

// Только в тестах: тестовый сервер на 127.0.0.1 объявляется разрешённым адресом.
const local = (patch: Partial<SafeFetchOptions> = {}): SafeFetchOptions => ({
  userAgent: 'test',
  resolve: async () => ['127.0.0.1'],
  isAllowed: (ip) => ip === '127.0.0.1' || isPublicAddress(ip),
  allowedPorts: [String(port)],
  ...patch,
});
const at = (path: string) => `http://site.test:${port}${path}`;
const strict: SafeFetchOptions = { userAgent: 'test', timeoutMs: 1000 };

describe('адреса', () => {
  it.each([
    '127.0.0.1', '0.0.0.0', '10.1.2.3', '172.16.0.1', '192.168.1.1', '100.64.0.1', '169.254.169.254', '224.0.0.1',
    '255.255.255.255', '::1', '::', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '::127.0.0.1', '64:ff9b::7f00:1',
    '64:ff9b:1::1', 'fe80::1', 'fc00::1', 'fd12::1', 'ff02::1', '2002:7f00:1::', '2001:0:1::1', 'не адрес',
  ])('%s закрыт', (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(['8.8.8.8', '93.184.216.34', '2a00:1450:4001::1'])('%s открыт', (ip) => expect(isPublicAddress(ip)).toBe(true));
});

describe('safeFetch', () => {
  it.each([
    'http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0177.0.0.1/', 'http://0x7f.1/',
    'http://169.254.169.254/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[64:ff9b::7f00:1]/',
  ])('не ходит на %s', async (url) => {
    const options = url.includes('localhost') ? { ...strict, resolve: async () => ['127.0.0.1', '::1'] } : strict;
    await expect(safeFetch(url, options)).rejects.toMatchObject({ reason: 'blocked' });
  });
  it.each(['ftp://a.example/', 'file:///etc/passwd', 'http://user:pw@a.example/', 'http://a.example:8080/'])('отклоняет %s', async (url) => {
    await expect(safeFetch(url, strict)).rejects.toMatchObject({ reason: 'blocked' });
  });
  it('один закрытый адрес из нескольких запрещает имя целиком', async () => {
    const options = { ...strict, resolve: async () => ['93.184.216.34', '10.0.0.1'] };
    await expect(safeFetch('http://mixed.test/', options)).rejects.toMatchObject({ reason: 'blocked' });
  });
  it('получает страницу, сохраняя Host', async () => {
    requests = [];
    const response = await safeFetch(at('/'), local());
    expect(response).toMatchObject({ status: 200, body: '<p>ok</p>', truncated: false });
    expect(requests).toEqual([`site.test:${port}/`]);
  });
  it('переход на частный адрес и метаданные запрещён', async () => {
    for (const path of ['/private', '/metadata']) {
      await expect(safeFetch(at(path), local())).rejects.toMatchObject({ reason: 'blocked' });
    }
  });
  it('не больше трёх переходов', async () => {
    requests = [];
    await expect(safeFetch(at('/loop'), local())).rejects.toMatchObject({ reason: 'redirects' });
    expect(requests).toHaveLength(4);
  });
  it('подмена DNS между проверкой и соединением не действует: имя разрешается один раз', async () => {
    const resolve = vi.fn().mockResolvedValueOnce(['127.0.0.1']).mockResolvedValue(['10.0.0.1']);
    await expect(safeFetch(at('/'), local({ resolve }))).resolves.toMatchObject({ status: 200 });
    expect(resolve).toHaveBeenCalledTimes(1);
  });
  it('большой ответ обрезается на 512 КБ', async () => {
    const response = await safeFetch(at('/big'), local());
    expect([response.body.length, response.truncated]).toEqual([MAX_BYTES, true]);
  });
  it('медленный ответ и капающее тело прерываются по таймауту', async () => {
    for (const path of ['/slow', '/drip']) {
      await expect(safeFetch(at(path), local({ timeoutMs: 300 }))).rejects.toMatchObject({ reason: 'timeout' });
    }
  });
  it('тело не-HTML не читается', async () => {
    await expect(safeFetch(at('/file'), local())).resolves.toMatchObject({ body: '' });
  });
  it('отказ соединения отличается от прочих ошибок', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const free = String((closed.address() as AddressInfo).port);
    await new Promise((resolve) => closed.close(resolve));
    await expect(safeFetch(`http://site.test:${free}/`, local({ allowedPorts: [free] }))).rejects.toMatchObject({ reason: 'refused' });
  });
});

describe('вывод о сайте', () => {
  const response = (status: number, body = '<p>Салон</p>') => ({ status, body, url: '', contentType: 'text/html', truncated: false });
  it('2xx HTML: жив', () => expect(judge(response(200)).outcome).toBe('ok'));
  it.each([401, 403, 404, 429, 500, 503])('%i: не удалось проверить', (s) => expect(judge(response(s)).outcome).toBe('unverified'));
  it('капча и припаркованный домен не подтверждают сайт', () => {
    expect(judge(response(200, '<title>Just a moment...</title>')).outcome).toBe('unverified');
    expect(judge(response(200, 'This domain is for sale')).outcome).toBe('unverified');
  });
});
