import type { Repo } from '../db/repo.ts';
import { DEFAULT_SETTINGS, type Settings } from '../outreach/types.ts';

export function readSettings(repo: Repo): Settings {
  const stored = repo.getMeta('settings');
  return stored ? (JSON.parse(stored) as Settings) : DEFAULT_SETTINGS;
}

export const writeSettings = (repo: Repo, settings: Settings) => repo.setMeta('settings', JSON.stringify(settings));
