// Настройки из переменных окружения. Только для сервера.
import path from 'node:path';

const num = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value && Number.isFinite(n) && n > 0 ? n : fallback;
};

export function config() {
  const env = process.env;
  const contact = env.GEOCODER_CONTACT?.trim();
  return {
    demo: env.APP_MODE === 'demo',
    dataDir: path.resolve(/* turbopackIgnore: true */ env.DATA_DIR || 'data'),
    nominatimUrl: (env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, ''),
    overpassUrl: env.OVERPASS_URL || 'https://overpass.private.coffee/api/interpreter',
    osmEnabled: env.OSM_ENABLED !== 'false',
    userAgent: `LeadMap/0.1 (local personal app${contact ? `; ${contact}` : ''})`,
    mapStyle: env.MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron',
    mapStyleDark: env.MAP_STYLE_URL_DARK || 'https://tiles.openfreemap.org/styles/dark',
    maxAreaKm2: num(env.MAX_AREA_KM2, 3000),
    osmMaxAreaKm2: num(env.OSM_MAX_AREA_KM2, 700),
    minConfidence: num(env.MIN_CONFIDENCE, 0.6),
    geminiKey: env.GEMINI_API_KEY?.trim() ?? '',
    geminiModel: env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash',
  };
}
