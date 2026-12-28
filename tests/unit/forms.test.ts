import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

// Форма без method="post" при отправке средствами браузера кладёт поля в адрес.
test('у каждой формы method="post" и кнопка отправки, недоступная до готовности страницы', () => {
  const root = new URL('../../src', import.meta.url).pathname;
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'));
  let forms = 0;
  for (const file of files) {
    const source = readFileSync(path.join(root, file), 'utf8');
    for (const [form] of source.matchAll(/<form\b[\s\S]*?<\/form>/g)) {
      forms++;
      expect(form, file).toContain('method="post"');
      expect(form, file).toMatch(/disabled=\{!ready/);
    }
  }
  expect(forms).toBeGreaterThanOrEqual(3);
});
