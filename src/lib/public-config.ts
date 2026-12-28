// То, что можно знать и демо: ни путей к данным, ни ключей, ни адресов источников здесь нет.

/** На Vercel бывает только демо, даже если забыли задать APP_MODE. */
export const isDemo = (env: Record<string, string | undefined> = process.env) => !!env.VERCEL || env.APP_MODE === 'demo';

export const mapStyles = (env: Record<string, string | undefined> = process.env) => ({
  mapStyle: env.MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron',
  mapStyleDark: env.MAP_STYLE_URL_DARK || 'https://tiles.openfreemap.org/styles/dark',
});
