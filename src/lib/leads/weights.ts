// Все веса оценки в одном месте.
import type { SiteStatus } from '../types.ts';

export const STATUS_POINTS: Record<SiteStatus, number> = {
  CONFIRMED_NO_SITE: 50,
  LIKELY_NO_SITE: 45,
  SITE_BROKEN: 42,
  SOCIAL_ONLY: 38,
  UNKNOWN: 28,
  HAS_SITE: 0,
};

export const POINTS = {
  phone: 15,
  email: 10,
  social: 5,
  categoryHigh: 20,
  categoryMedium: 10,
  confidenceHigh: 10,
  confidenceMedium: 5,
  chain: -30,
  government: -30,
  nonbusiness: -30,
};

export const CONFIDENCE_HIGH = 0.85;
export const CONFIDENCE_MEDIUM = 0.7;
/** У кого есть сайт, тот не клиент на первый сайт. */
export const HAS_SITE_CAP = 15;
/** Сколько точек с одним названием или сайтом в выдаче считаем сетью. */
export const CHAIN_SIZE = 3;

export const HIGH_VALUE = /salon|beauty|hair|barber|nail|spa\b|^spa|skin_care|tattoo|dental|dentist|clinic|doctor|veterinar|auto|car_|tire|hotel|hostel|guest_house|lodging|holiday_rental|repair|contractor|construction|roofing|hvac|plumb|electrician|interior_design|windows_install|furniture|remodel/;
export const MEDIUM_VALUE = /restaurant|cafe|coffee|bakery|catering|florist|flower|gym|fitness|yoga|dance|school|preschool|day_care|tour|travel|real_estate|lawyer|law_firm|legal|account|photograph|event|wedding|printing|cleaning|laundry|optic|eyewear|pharmacy|pet/;
