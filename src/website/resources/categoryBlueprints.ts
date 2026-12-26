import type {
  BusinessCategory,
  SiteBackgroundTreatment,
  SiteModuleConfig,
  SiteSectionKind,
} from '../../types';

export interface CategoryBlueprint {
  category: BusinessCategory;
  accentHex: string;
  defaultBackground: SiteBackgroundTreatment;
  headingFont: string;
  bodyFont: string;
  navAnchorLimit: number;
  defaultModules: SiteModuleConfig[];
  allowedCrudTabs: string[];
}

export interface AddableSectionEntry {
  kind: SiteSectionKind;
  labelFr: string;
  labelAr: string;
  labelEn: string;
  descFr: string;
  descAr: string;
  descEn: string;
}

export const ADDABLE_SECTION_CATALOG: AddableSectionEntry[] = [
  { kind: 'feature_cards', labelFr: 'Points forts', labelAr: 'المميزات', labelEn: 'Highlights', descFr: 'Cartes de valeur', descAr: 'بطاقات المميزات', descEn: 'Value cards' },
  { kind: 'pricing_plans', labelFr: 'Forfaits', labelAr: 'الباقات', labelEn: 'Pricing plans', descFr: 'Grille de formules', descAr: 'جدول الباقات', descEn: 'Tier cards' },
  { kind: 'catalog_listing', labelFr: 'Catalogue', labelAr: 'الكتالوج', labelEn: 'Catalog', descFr: 'Produits ou services', descAr: 'منتجات أو خدمات', descEn: 'Products or services' },
  { kind: 'price_list', labelFr: 'Liste des prix', labelAr: 'قائمة الأسعار', labelEn: 'Price list', descFr: 'Tarifs détaillés', descAr: 'الأسعار التفصيلية', descEn: 'Itemized rates' },
  { kind: 'steps', labelFr: 'Étapes', labelAr: 'الخطوات', labelEn: 'Steps', descFr: 'Comment ça marche', descAr: 'كيف يعمل', descEn: 'Process steps' },
  { kind: 'stats', labelFr: 'Chiffres clés', labelAr: 'الأرقام', labelEn: 'Key stats', descFr: 'Indicateurs', descAr: 'المؤشرات', descEn: 'Metrics' },
  { kind: 'testimonials', labelFr: 'Témoignages', labelAr: 'آراء العملاء', labelEn: 'Testimonials', descFr: 'Avis clients', descAr: 'التقييمات', descEn: 'Customer reviews' },
  { kind: 'faq', labelFr: 'FAQ', labelAr: 'الأسئلة الشائعة', labelEn: 'FAQ', descFr: 'Questions fréquentes', descAr: 'أسئلة متكررة', descEn: 'Common questions' },
  { kind: 'gallery', labelFr: 'Galerie', labelAr: 'المعرض', labelEn: 'Gallery', descFr: 'Visuels', descAr: 'الصور', descEn: 'Photos' },
  { kind: 'hours', labelFr: 'Horaires', labelAr: 'الأوقات', labelEn: 'Hours', descFr: 'Ouverture', descAr: 'ساعات العمل', descEn: 'Opening hours' },
  { kind: 'locations', labelFr: 'Agences', labelAr: 'الفروع', labelEn: 'Locations', descFr: 'Adresses & carte', descAr: 'العناوين والخريطة', descEn: 'Branches & map' },
  { kind: 'team', labelFr: 'Équipe', labelAr: 'الفريق', labelEn: 'Team', descFr: 'Collaborateurs', descAr: 'الأعضاء', descEn: 'Members' },
  { kind: 'booking_form', labelFr: 'Formulaire', labelAr: 'نموذج الطلب', labelEn: 'Form', descFr: 'Contact / Réservation', descAr: 'تواصل / حجز', descEn: 'Inquiry / Booking' },
] as AddableSectionEntry[];

const DEFAULT_CORE_MODULES: SiteModuleConfig[] = [
  { id: 'header', kind: 'header' as SiteSectionKind, enabled: true, locked: true, order: 0 },
  { id: 'hero', kind: 'hero' as SiteSectionKind, enabled: true, locked: true, order: 1 },
  { id: 'features', kind: 'feature_cards' as SiteSectionKind, enabled: true, locked: false, order: 2, eyebrowFr: 'Atouts', eyebrowAr: 'المميزات', eyebrowEn: 'Highlights', headingFr: 'Nos points forts', headingAr: 'أبرز مميزاتنا', headingEn: 'Why choose us' },
  { id: 'catalog', kind: 'catalog_listing' as SiteSectionKind, enabled: true, locked: false, order: 3, eyebrowFr: 'Offres', eyebrowAr: 'العروض', eyebrowEn: 'Catalog', headingFr: 'Catalogue', headingAr: 'الكتالوج', headingEn: 'Catalog' },
  { id: 'pricing', kind: 'pricing_plans' as SiteSectionKind, enabled: true, locked: false, order: 4, eyebrowFr: 'Tarifs', eyebrowAr: 'الأسعار', eyebrowEn: 'Pricing', headingFr: 'Nos formules', headingAr: 'باقاتنا', headingEn: 'Our plans' },
  { id: 'hours', kind: 'hours' as SiteSectionKind, enabled: true, locked: false, order: 5, eyebrowFr: 'Horaires', eyebrowAr: 'الأوقات', eyebrowEn: 'Hours', headingFr: 'Horaires d’ouverture', headingAr: 'ساعات العمل', headingEn: 'Opening hours' },
  { id: 'final_cta', kind: 'final_cta' as SiteSectionKind, enabled: true, locked: true, order: 6 },
  { id: 'footer', kind: 'footer' as SiteSectionKind, enabled: true, locked: true, order: 7 },
];

const CATEGORY_ACCENTS: Record<string, string> = {
  membership_session: '#E8473F',
  appointment_service: '#E0589B',
  pos_inventory: '#F28A2E',
  project_milestone: '#4A86E6',
  rental_booking: '#3DB9A8',
  education_cohort: '#8E5BE3',
  freelance_solo: '#14110F',
  trading_commercial: '#CF5A2E',
  medical_clinic: '#2B8A7E',
  legal_accounting: '#1F3A5F',
  auto_garage: '#D9480F',
  real_estate: '#8A6A3E',
  manufacturing_production: '#495057',
  logistics_delivery: '#1971C2',
  construction_contractor: '#E67700',
  agriculture_farming: '#4B8B3B',
};

export function getCategoryBlueprint(category: BusinessCategory): CategoryBlueprint {
  return {
    category,
    accentHex: CATEGORY_ACCENTS[category] || '#CF5A2E',
    defaultBackground: 'warm_paper',
    headingFont: "'Allo', system-ui, sans-serif",
    bodyFont: "'Allo', system-ui, sans-serif",
    navAnchorLimit: 5,
    defaultModules: DEFAULT_CORE_MODULES.map((m) => ({ ...m })),
    allowedCrudTabs: [
      'plans',
      'featureCards',
      'steps',
      'stats',
      'priceRows',
      'scheduleSlots',
      'milestones',
      'testimonials',
      'faqs',
      'logoStrip',
      'galleryLabels',
      'blockedDays',
      'hours',
      'mapPins',
    ],
  };
}

export function resolveOrderedModules(
  category: BusinessCategory,
  customModules?: SiteModuleConfig[] | null,
  options?: { showHoursSection?: boolean; showShowcaseSection?: boolean }
): SiteModuleConfig[] {
  const bp = getCategoryBlueprint(category);
  const base =
    Array.isArray(customModules) && customModules.length > 0
      ? customModules.map((m) => ({ ...m }))
      : bp.defaultModules.map((m) => ({ ...m }));

  return base
    .map((m, i) => {
      if (m.kind === ('hours' as SiteSectionKind) && options?.showHoursSection === false) {
        return { ...m, enabled: false, order: m.order ?? i };
      }
      if (m.kind === ('gallery' as SiteSectionKind) && options?.showShowcaseSection === false) {
        return { ...m, enabled: false, order: m.order ?? i };
      }
      return { ...m, order: m.order ?? i };
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function createDefaultModuleForKind(
  kind: SiteSectionKind,
  existing: SiteModuleConfig[]
): SiteModuleConfig {
  const entry = ADDABLE_SECTION_CATALOG.find((e) => e.kind === kind);
  const baseId = String(kind);
  let id = baseId;
  let n = 2;
  const ids = new Set(existing.map((m) => m.id));
  while (ids.has(id)) {
    id = `${baseId}_${n++}`;
  }
  return {
    id,
    kind,
    enabled: true,
    locked: false,
    order: existing.length,
    headingFr: entry?.labelFr || String(kind),
    headingAr: entry?.labelAr || String(kind),
    headingEn: entry?.labelEn || String(kind),
  };
}
