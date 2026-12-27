import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

// Личный режим в тестах работает на отдельной пустой базе.
const dataDir = mkdtempSync(path.join(tmpdir(), 'leadmap-e2e-'));
const server = (port: number, env: Record<string, string>) => ({
  command: `npx next start -H 127.0.0.1 -p ${port}`,
  url: `http://127.0.0.1:${port}/icon.svg`,
  reuseExistingServer: false,
  env: { NEXT_TELEMETRY_DISABLED: '1', ...env },
});

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 2,
  reporter: 'list',
  // Установленный Chrome; без него: npx playwright install chromium и убрать channel.
  use: { channel: 'chrome', viewport: { width: 1440, height: 900 } },
  projects: [
    { name: 'demo', testMatch: 'demo.spec.ts', use: { baseURL: 'http://127.0.0.1:3101' } },
    { name: 'private', testMatch: 'private.spec.ts', use: { baseURL: 'http://127.0.0.1:3102' } },
  ],
  // Геокодер личного режима направлен в закрытый порт: тесты никуда не ходят.
  webServer: [server(3101, { APP_MODE: 'demo' }), server(3102, { APP_MODE: 'private', DATA_DIR: dataDir, NOMINATIM_URL: 'http://127.0.0.1:9', OSM_ENABLED: 'false' })],
});
