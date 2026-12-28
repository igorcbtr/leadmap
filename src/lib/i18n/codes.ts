// Коды, по которым словари берут тексты. Оба словаря обязаны перечислить каждый.
export type EvidenceCode =
  | 'manualNoSite' | 'manualHasSite' | 'siteListed' | 'check_alive' | 'check_broken' | 'check_failed_once' | 'check_unverified'
  | 'emailSiteAlive' | 'emailSiteDead' | 'emailSiteUnverified' | 'emailDomain'
  | 'nameSiteAlive' | 'nameSiteDead' | 'nameSiteUnverified' | 'nameDomain'
  | 'onlySocial' | 'noSiteField' | 'osmNoSite' | 'osmOnly' | 'osmNotMatched';

export type ScoreCode =
  | `status_${import('../types.ts').SiteStatus}`
  | 'phone' | 'email' | 'social' | 'categoryHigh' | 'categoryMedium' | 'confidenceHigh' | 'confidenceMedium'
  | 'chain' | 'government' | 'nonbusiness' | 'closed';

export type RuleCode = 'MD' | 'RU' | 'GE' | 'UA' | 'KZ' | 'other';
