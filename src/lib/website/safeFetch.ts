// Загрузка чужой страницы без доступа к своей сети: проверяются все адреса имени, соединение идёт
// строго с уже проверенным IP (Host и SNI сохраняются), переходы разбираются вручную.
import { Resolver } from 'node:dns/promises';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

export const MAX_REDIRECTS = 3;
export const TIMEOUT_MS = 5000;
export const MAX_BYTES = 512 * 1024;

// Два отдельных списка: общий BlockList путает IPv4 и IPv4-mapped адреса.
const blocked4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked4.addSubnet(net, prefix, 'ipv4');

// Для IPv6 разрешён только глобальный unicast 2000::/3 без служебных диапазонов. Всё остальное, в том числе
// ::1, ::ffff:0:0/96, NAT64 64:ff9b::/96, fc00::/7, fe80::/10 и multicast, запрещено.
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new BlockList();
for (const [net, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  blocked6.addSubnet(net, prefix, 'ipv6');
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked4.check(address, 'ipv4');
  if (family === 6) return !address.includes('%') && global6.check(address, 'ipv6') && !blocked6.check(address, 'ipv6');
  return false;
}

export type FetchFailure = 'blocked' | 'dns_fail' | 'refused' | 'timeout' | 'redirects' | 'error';

export class SafeFetchError extends Error {
  readonly reason: FetchFailure;
  constructor(reason: FetchFailure, message = reason as string) {
    super(message);
    this.reason = reason;
  }
}

export interface SafeResponse {
  status: number;
  url: string;
  contentType: string;
  /** Только для HTML, не больше MAX_BYTES. */
  body: string;
  truncated: boolean;
}

export interface SafeFetchOptions {
  userAgent: string;
  timeoutMs?: number;
  maxBytes?: number;
  // Подменяются только в тестах.
  resolve?: (host: string) => Promise<string[]>;
  isAllowed?: (address: string) => boolean;
  allowedPorts?: string[];
}

/** NXDOMAIN даёт ENOTFOUND; нет сети или молчит DNS — другие коды, они не считаются доказательством. */
async function resolveHost(host: string): Promise<string[]> {
  const resolver = new Resolver({ timeout: 2000, tries: 2 });
  const results = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)]);
  const addresses = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  if (addresses.length) return addresses;
  const codes = results.map((r) => (r.status === 'rejected' ? (r.reason as NodeJS.ErrnoException).code : ''));
  if (codes.includes('ENOTFOUND') && codes.every((c) => c === 'ENOTFOUND' || c === 'ENODATA')) {
    throw new SafeFetchError('dns_fail', 'NXDOMAIN');
  }
  throw new SafeFetchError('error', `DNS: ${codes.join(', ')}`);
}

interface Hop {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  truncated: boolean;
}

function connect(url: URL, address: string, options: SafeFetchOptions, signal: AbortSignal): Promise<Hop> {
  const family = isIP(address);
  // Имя не разрешается повторно: подмена DNS между проверкой и соединением ничего не даёт.
  const lookup = ((_host: string, opts: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    if (opts.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  }) as unknown as LookupFunction;
  const maxBytes = options.maxBytes ?? MAX_BYTES;

  return new Promise((resolve, reject) => {
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(
      url,
      {
        method: 'GET',
        agent: false,
        lookup,
        signal,
        headers: { 'User-Agent': options.userAgent, Accept: 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity' },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = (truncated: boolean) => {
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).subarray(0, maxBytes), truncated });
          response.destroy();
        };
        // Тело нужно только у успешной HTML-страницы.
        if ((response.statusCode ?? 0) >= 300 || !/html/i.test(response.headers['content-type'] ?? '')) return finish(false);
        response.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= maxBytes) finish(size > maxBytes);
        });
        response.on('end', () => finish(false));
        response.on('error', reject);
      },
    );
    request.on('error', reject);
    request.end();
  });
}

export async function safeFetch(rawUrl: string, options: SafeFetchOptions): Promise<SafeResponse> {
  const isAllowed = options.isAllowed ?? isPublicAddress;
  const resolve = options.resolve ?? resolveHost;
  const signal = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);
  const aborted = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(new SafeFetchError('timeout')), { once: true }),
  );
  aborted.catch(() => {});

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SafeFetchError('blocked', 'bad url');
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new SafeFetchError('blocked', 'scheme');
    if (url.username || url.password) throw new SafeFetchError('blocked', 'credentials in url');
    if (url.port && !(options.allowedPorts ?? []).includes(url.port)) throw new SafeFetchError('blocked', 'port');
    // URL сам приводит десятичную и восьмеричную запись IPv4 к обычной.
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [host] : await Promise.race([resolve(host), aborted]);
    if (!addresses.length || !addresses.every(isAllowed)) throw new SafeFetchError('blocked', 'private address');

    let result: Hop;
    try {
      // Сначала IPv4: у домашних сетей часто нет IPv6.
      const address = addresses.find((a) => isIP(a) === 4) ?? addresses[0];
      result = await Promise.race([connect(url, address, options, signal), aborted]);
    } catch (error) {
      if (signal.aborted) throw new SafeFetchError('timeout');
      if (error instanceof SafeFetchError) throw error;
      const code = (error as NodeJS.ErrnoException).code;
      throw new SafeFetchError(code === 'ECONNREFUSED' ? 'refused' : 'error', code ?? String(error));
    }

    const location = result.headers.location;
    if (result.status >= 300 && result.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    return {
      status: result.status,
      url: url.toString(),
      contentType: result.headers['content-type'] ?? '',
      body: result.body.toString('utf8'),
      truncated: result.truncated,
    };
  }
  throw new SafeFetchError('redirects');
}
