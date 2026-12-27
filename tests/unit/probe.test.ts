import { describe, expect, it, vi } from 'vitest';
import { createProber } from '@/lib/website/probe.ts';
import { safeFetch, SafeFetchError } from '@/lib/website/safeFetch.ts';

vi.mock(import('@/lib/website/safeFetch.ts'), async (original) => ({ ...(await original()), safeFetch: vi.fn() }));

const page = { status: 200, url: '', contentType: 'text/html', body: '<p>ok</p>', truncated: false };

describe('отказ по https', () => {
  it('сайт, работающий только по http, не считается сломанным', async () => {
    vi.mocked(safeFetch).mockRejectedValueOnce(new SafeFetchError('refused')).mockResolvedValueOnce(page);
    const check = await createProber({ userAgent: 'x' }).probeSite('https://aurora.example/');
    expect(check).toMatchObject({ url: 'https://aurora.example/', outcome: 'ok' });
  });
  it('отказ по обоим протоколам остаётся отказом', async () => {
    vi.mocked(safeFetch).mockRejectedValue(new SafeFetchError('refused'));
    const check = await createProber({ userAgent: 'x' }).probeSite('https://aurora.example/');
    expect(check.outcome).toBe('refused');
  });
});
