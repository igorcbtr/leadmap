import { ru } from '@/lib/i18n/ru.ts';
import type { SiteStatus } from '@/lib/types.ts';

// Цвета точек на карте и меток в списке. Значение дублируется текстом, цвет не единственный признак.
export const STATUS_COLORS: Record<SiteStatus, string> = {
  CONFIRMED_NO_SITE: '#be123c',
  LIKELY_NO_SITE: '#e8590c',
  SITE_BROKEN: '#9333ea',
  SOCIAL_ONLY: '#2563eb',
  UNKNOWN: '#64748b',
  HAS_SITE: '#15803d',
};

export function StatusBadge({ status }: { status: SiteStatus }) {
  return (
    <span className="badge">
      <span className="dot" style={{ background: STATUS_COLORS[status] }} aria-hidden="true" />
      {ru.status[status]}
    </span>
  );
}
