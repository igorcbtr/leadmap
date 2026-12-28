import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDemoBuild } from '../../scripts/check-demo-build.ts';
import { buildTarget, securityHeaders } from '../../src/lib/build/options.ts';
import { config } from '../../src/lib/config.ts';
import { isDemo } from '../../src/lib/public-config.ts';

describe('режим', () => {
  it('на Vercel бывает только демо, даже без APP_MODE или с private', () => {
    expect(isDemo({ VERCEL: '1' })).toBe(true);
    expect(isDemo({ VERCEL: '1', APP_MODE: 'private' })).toBe(true);
    expect(isDemo({})).toBe(false);
    expect(buildTarget({ VERCEL: '1' })).toEqual({ demo: true, pageExtensions: ['demo.tsx', 'demo.ts'], distDir: '.next' });
  });

  it('config() видит то же самое', () => {
    const before = process.env.VERCEL;
    process.env.VERCEL = '1';
    try {
      expect(config().demo).toBe(true);
    } finally {
      if (before === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = before;
    }
  });

  it('на своём компьютере сборки лежат в разных папках', () => {
    expect(buildTarget({}).distDir).toBe('.next');
    expect(buildTarget({ APP_MODE: 'demo' }).distDir).toBe('.next-demo');
  });

  it('CSP пускает только карту из настроек; eval только в dev', () => {
    const csp = (env: Record<string, string>, dev = false) => securityHeaders(env, dev)[0].value;
    expect(csp({})).toContain("connect-src 'self' https://tiles.openfreemap.org;");
    expect(csp({ MAP_STYLE_URL: 'https://maps.example.com/a.json' })).toContain('https://maps.example.com');
    expect(csp({})).not.toContain('unsafe-eval');
    expect(csp({}, true)).toContain('unsafe-eval');
  });
});

describe('проверка результата сборки', () => {
  function build(code: string, traced: string[] = []) {
    const root = mkdtempSync(path.join(tmpdir(), 'leadmap-build-'));
    const dir = path.join(root, '.next-demo', 'server', 'app');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'page.js'), code);
    writeFileSync(path.join(dir, 'page.js.nft.json'), JSON.stringify({ version: 1, files: traced }));
    return checkDemoBuild(path.join(root, '.next-demo'), root, ['secret-value-123']);
  }

  it('чистая сборка проходит', () => {
    expect(build('export default 1', ['../../../node_modules/react/index.js', '../../../.env.example'])).toEqual([]);
  });

  it.each(['require("node:sqlite")', 'require("@duckdb/node-api")', 'new GoogleGenAI()', 'https://nominatim.openstreetmap.org'])(
    'находит %s',
    (code) => expect(build(code)).not.toEqual([]),
  );

  it('находит значение ключа и не повторяет его', () => {
    const problems = build('const k = "secret-value-123"');
    expect(problems).toHaveLength(1);
    expect(problems.join()).not.toContain('secret-value-123');
  });

  it.each(['node_modules/@duckdb/node-api/index.js', 'node_modules/@google/genai/index.js', 'data/leadmap.db', '.env.local'])(
    'находит в трассировке %s',
    (file) => expect(build('export default 1', [`../../../${file}`])).toHaveLength(1),
  );

  it('пустая папка это тоже нарушение', () => {
    expect(checkDemoBuild(path.join(tmpdir(), 'нет-такой-сборки'), tmpdir())).toHaveLength(1);
  });
});
