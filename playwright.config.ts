import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

// Личный режим в тестах работает на отдельных пустых базах. Через окружение: конфиг читает и каждый воркер.
const temp = () => mkdtempSync(path.join(tmpdir(), 'leadmap-e2e-'));
const dataDir = temp();
process.env.LEADMAP_E2E_CRM_DIR ??= temp();
const hydrationDir = temp();
process.env.LEADMAP_E2E_BACKUP_DIR ??= temp();
// Демо не должно ничего писать на диск: этой папки не будет и после тестов.
process.env.LEADMAP_E2E_DEMO_DIR ??= path.join(temp(), 'data');
const server = (port: number, env: Record<string, string>) => ({
  command: `npx next start -H 127.0.0.1 -p ${port}`,
  url: `http://127.0.0.1:${port}/icon.svg`,
  reuseExistingServer: false,
  // Пустой ключ перекрывает .env.local: тесты никогда не вызывают настоящий Gemini.
  env: { NEXT_TELEMETRY_DISABLED: '1', GEMINI_API_KEY: '', ...env },
});

const offline = (dir: string) => ({ APP_MODE: 'private', DATA_DIR: dir, NOMINATIM_URL: 'http://127.0.0.1:9', OSM_ENABLED: 'false' });

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 2,
  reporter: 'list',
  // Установленный Chrome; без него: npx playwright install chromium и убрать channel.
  use: { channel: 'chrome', viewport: { width: 1440, height: 900 }, locale: 'ru-RU' },
  projects: [
    { name: 'demo', testMatch: /demo(-crm|-hydration|-lang|-seed|-about)?\.spec\.ts/, use: { baseURL: 'http://127.0.0.1:3101' } },
    { name: 'private', testMatch: 'private.spec.ts', use: { baseURL: 'http://127.0.0.1:3102' } },
    { name: 'private-crm', testMatch: ['private-crm.spec.ts', 'private-race.spec.ts'], use: { baseURL: 'http://127.0.0.1:3103' } },
    // Восстановление заменяет всех клиентов базы, поэтому своя база и по одному тесту за раз.
    { name: 'private-backup', testMatch: 'private-backup.spec.ts', workers: 1, use: { baseURL: 'http://127.0.0.1:3105' } },
    { name: 'private-hydration', testMatch: 'private-hydration.spec.ts', use: { baseURL: 'http://127.0.0.1:3104' } },
  ],
  // Геокодер личного режима направлен в закрытый порт: тесты никуда не ходят.
  webServer: [
    server(3101, { APP_MODE: 'demo', DATA_DIR: process.env.LEADMAP_E2E_DEMO_DIR }),
    server(3102, offline(dataDir)),
    server(3103, offline(process.env.LEADMAP_E2E_CRM_DIR)),
    server(3104, offline(hydrationDir)),
    server(3105, offline(process.env.LEADMAP_E2E_BACKUP_DIR)),
  ],
});
