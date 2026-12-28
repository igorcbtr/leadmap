import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';
import { buildTarget, securityHeaders } from './src/lib/build/options.ts';

export default function config(phase: string): NextConfig {
  const { pageExtensions, distDir } = buildTarget(process.env);
  return {
    pageExtensions,
    distDir,
    // Нативный модуль DuckDB не упаковывается бандлером.
    serverExternalPackages: ['@duckdb/node-api', '@duckdb/node-bindings'],
    poweredByHeader: false,
    // Оптимизатор картинок не нужен: не загружается libvips.
    images: { unoptimized: true },
    headers: async () => [{ source: '/:path*', headers: securityHeaders(process.env, phase === PHASE_DEVELOPMENT_SERVER) }],
  };
}
