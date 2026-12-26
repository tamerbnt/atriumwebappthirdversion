import type { BusinessSiteRecord, SiteSectionKind, WebsiteLanguage } from '../../types';

export function countEmptyFillableSections(_site: BusinessSiteRecord): number {
  return 0;
}

export function populateSectionStarterData(
  site: BusinessSiteRecord,
  sectionKind: SiteSectionKind,
  _moduleId: string,
  lang: WebsiteLanguage
): { draftContent: BusinessSiteRecord['draftContent']; filledCount: number } {
  const custom = { ...(site.draftContent?.customSectionsData || {}) } as Record<string, unknown>;
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr);

  if (sectionKind === ('feature_cards' as SiteSectionKind) && !Array.isArray(custom.featureCards)) {
    custom.featureCards = [
      { id: 'f1', title: L('Fast service', 'Service rapide', 'خدمة سريعة'), desc: L('Responsive local team.', 'Équipe réactive.', 'فريق محلي سريع.') },
      { id: 'f2', title: L('Transparent pricing', 'Tarifs clairs', 'أسعار واضحة'), desc: L('No hidden fees.', 'Sans frais cachés.', 'بدون رسوم خفية.') },
    ];
    return { draftContent: { ...site.draftContent, customSectionsData: custom }, filledCount: 2 };
  }
  return { draftContent: { ...site.draftContent, customSectionsData: custom }, filledCount: 0 };
}

export function populateAllEmptyCustomSections(
  site: BusinessSiteRecord,
  _lang: WebsiteLanguage
): { draftContent: BusinessSiteRecord['draftContent']; filledSections: string[] } {
  return { draftContent: { ...site.draftContent }, filledSections: [] };
}
