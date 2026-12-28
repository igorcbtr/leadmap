// Настройки сборки Next: какие файлы считать страницами и какие заголовки отдавать.
import { isDemo, mapStyles } from '../public-config.ts';

type Env = Record<string, string | undefined>;

/** Демо и личный режим это разные сборки: в демо попадают только файлы *.demo.ts(x). */
export function buildTarget(env: Env) {
  const demo = isDemo(env) || !!env.LEADMAP_DEMO_BUILD;
  return {
    demo,
    pageExtensions: demo ? ['demo.tsx', 'demo.ts'] : ['tsx', 'ts'],
    // Vercel ждёт результат в .next. На своём компьютере сборки не должны затирать друг друга.
    distDir: demo && !env.VERCEL ? '.next-demo' : '.next',
  };
}

export function securityHeaders(env: Env, dev: boolean) {
  const { mapStyle, mapStyleDark } = mapStyles(env);
  const map = [...new Set([mapStyle, mapStyleDark].map((url) => new URL(url).origin))].join(' ');
  // Предпросмотр сайта и листовка это iframe с srcdoc: он наследует эти правила.
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${map}`,
    `connect-src 'self' ${map}`,
    "worker-src 'self' blob:",
    "font-src 'self' data:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return [
    { key: 'Content-Security-Policy', value: policy },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ];
}
