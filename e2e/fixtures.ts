import { test as base, expect } from '@playwright/test';

const BLANK_STYLE = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dde3ea' } }] };

/** Тесты не ходят в интернет: подложка подменяется пустой, всё остальное внешнее записывается и блокируется. */
export const test = base.extend<{ external: string[] }>({
  external: [
    async ({ page }, use) => {
      const external: string[] = [];
      await page.route(
        (url) => url.hostname !== '127.0.0.1',
        (route) => {
          if (route.request().url().startsWith('https://tiles.openfreemap.org/styles/')) return route.fulfill({ json: BLANK_STYLE });
          external.push(route.request().url());
          return route.abort();
        },
      );
      await use(external);
    },
    { auto: true },
  ],
});
export { expect };
