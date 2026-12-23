import type {
  BusinessCategory,
  BusinessSiteRecord,
  SiteBackgroundTreatment,
  SiteCatalogItem,
  SiteLocationRecord,
  SiteModuleConfig,
  SiteSectionKind,
  SiteShowcaseItem,
  SiteTeamMemberRecord,
  WebsiteLanguage,
} from '../../types';
import type { SiteCartItem } from '../motion/CartDrawer';
import type { ItemDetailPayload } from '../motion/ItemDetailModal';
import type { LightboxItem } from '../motion/LightboxModal';
import type { SummaryRecapRow } from '../motion/ModalDialog';
import type { CategoryBlueprint } from '../resources/categoryBlueprints';
import {
  getFeatureCardsCustomKey,
  resolveFeatureCards,
  resolveListingCatalogItems,
  resolvePlansData,
  resolvePriceListCatalogItems,
} from '../resources/sectionDataResolver';

export interface SiteSubmissionPayload {
  kind: 'booking' | 'order' | 'lead' | 'rental' | 'quote' | 'admission' | string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  wilayaCode?: number;
  commune?: string;
  deliveryMode?: string;
  voucherCode?: string;
  preferredDate?: string;
  preferredTime?: string;
  preferredStaffName?: string;
  selectedCatalogItemId?: string;
  selectedCatalogTitle?: string;
  notes?: string;
  consentGiven?: boolean;
  items?: SiteCartItem[];
  extra?: Record<string, string>;
}

export interface OpenFormModalOptions {
  title?: string;
  subtitle?: string;
  itemId?: string;
  itemTitle?: string;
  staffName?: string;
  dateFrom?: string;
  dateTo?: string;
  notes?: string;
  includeCart?: boolean;
  showDates?: boolean;
  showFulfillment?: boolean;
  showCompany?: boolean;
  submitLabel?: string;
}

export interface PreselectedFormState {
  itemId?: string;
  itemTitle?: string;
  staffName?: string;
  dateFrom?: string;
  dateTo?: string;
  notes?: string;
  targetStep?: 1 | 2 | 3;
  seq?: number;
}

export interface ListingsFilterState {
  query?: string;
  category?: string;
  maxBudget?: number;
  rooms?: number;
  sort?: 'featured' | 'price_asc' | 'price_desc';
  seq?: number;
}

export interface SiteRenderContext {
  site: BusinessSiteRecord;
  businessName: string;
  category: BusinessCategory;
  blueprint: CategoryBlueprint;
  lang: WebsiteLanguage;
  isRtl: boolean;
  globalBackground: SiteBackgroundTreatment;
  accentHex: string;
  modules: SiteModuleConfig[];
  navAnchors: SiteModuleConfig[];
  locations: SiteLocationRecord[];
  teamMembers: SiteTeamMemberRecord[];
  catalogItems: SiteCatalogItem[];
  showcaseItems: SiteShowcaseItem[];
  cart: SiteCartItem[];
  onAddToCart: (item: SiteCatalogItem) => void;
  onOpenCart: () => void;
  onChangeLang: (lang: WebsiteLanguage) => void;
  onScrollToSection: (selector: string) => void;
  onTriggerConversion: (patch?: {
    itemId?: string;
    itemTitle?: string;
    staffName?: string;
    dateFrom?: string;
    dateTo?: string;
    notes?: string;
    includeCart?: boolean;
    modalTitle?: string;
    modalSubtitle?: string;
    showDates?: boolean;
    showFulfillment?: boolean;
    showCompany?: boolean;
  }) => void;
  onOpenFormModal: (opts?: OpenFormModalOptions) => void;
  onRequestCancelModal: (label?: string) => void;
  onOpenLegalModal?: (doc: 'privacy' | 'terms') => void;
  onSelectForForm: (patch: Partial<Omit<PreselectedFormState, 'seq'>>) => void;
  preselectedFormState: PreselectedFormState;
  onSubmitForm: (payload: SiteSubmissionPayload) => Promise<{
    ok: boolean;
    referenceCode?: string;
    errorMessage?: string;
    summaryRows?: SummaryRecapRow[];
  }>;
  onVerifyVoucher?: (code: string) => Promise<{ valid: boolean; discountLabel?: string }>;
  onTrackParcel?: (trackingCode: string, phoneLast4?: string) => Promise<{
    found: boolean;
    stageIndex?: number;
    statusLabel?: string;
    destination?: string;
    updatedAt?: string;
  }>;
  onOpenLightbox: (items: LightboxItem[], idx: number) => void;
  onOpenItemDetail: (item: ItemDetailPayload) => void;
  onNotifyToast: (message: string) => void;
  customSections: Record<string, unknown>;
  listingsFilter: ListingsFilterState;
  onApplyListingsFilter: (patch: Partial<Omit<ListingsFilterState, 'seq'>>) => void;
  isEditorPreview?: boolean;
  previewDevice?: 'desktop' | 'tablet' | 'mobile';
  onJumpToCatalog?: (sectionKind?: SiteSectionKind, moduleId?: string) => void;
  onFillSectionSample?: (sectionKind: string, moduleId: string) => void;
}

export function pickLocalized(
  lang: WebsiteLanguage,
  values: { fr?: string | null; ar?: string | null; en?: string | null }
): string {
  const fr = (values.fr || '').trim();
  const ar = (values.ar || '').trim();
  const en = (values.en || '').trim();
  if (lang === 'ar') return ar || fr || en;
  if (lang === 'en') return en || fr || ar;
  return fr || en || ar;
}

export function pickModuleHeader(
  mod: Pick<
    SiteModuleConfig,
    | 'eyebrowFr'
    | 'eyebrowAr'
    | 'eyebrowEn'
    | 'headingFr'
    | 'headingAr'
    | 'headingEn'
    | 'subtitleFr'
    | 'subtitleAr'
    | 'subtitleEn'
    | 'ctaLabelFr'
    | 'ctaLabelAr'
    | 'ctaLabelEn'
  >,
  lang: WebsiteLanguage
): {
  eyebrow: string;
  heading: string;
  subtitle: string;
  ctaLabel: string;
} {
  return {
    eyebrow: pickLocalized(lang, {
      fr: mod.eyebrowFr,
      ar: mod.eyebrowAr,
      en: mod.eyebrowEn,
    }),
    heading: pickLocalized(lang, {
      fr: mod.headingFr,
      ar: mod.headingAr,
      en: mod.headingEn,
    }),
    subtitle: pickLocalized(lang, {
      fr: mod.subtitleFr,
      ar: mod.subtitleAr,
      en: mod.subtitleEn,
    }),
    ctaLabel: pickLocalized(lang, {
      fr: mod.ctaLabelFr,
      ar: mod.ctaLabelAr,
      en: mod.ctaLabelEn,
    }),
  };
}

export function getPrimaryFormTargetId(
  modules: ReadonlyArray<Pick<SiteModuleConfig, 'id' | 'kind' | 'enabled'>>
): string | null {
  const formMod = modules.find((m) => m.enabled && m.kind === 'form');
  return formMod ? formMod.id : null;
}

export function extractLocationsFromSite(site: BusinessSiteRecord): SiteLocationRecord[] {
  const explicit = Array.isArray(site.draftContent.locations)
    ? site.draftContent.locations.filter((loc) => loc && (loc.address || loc.addressFr || loc.name || Number.isFinite(loc.lat)))
    : [];
  if (explicit.length > 0) {
    return explicit;
  }
  const fallbackAddr = (site.settings.addressFr || site.settings.addressAr || '').trim();
  if (!fallbackAddr && !site.settings.phone) {
    return [];
  }
  return [
    {
      id: 'primary-location',
      name: site.settings.addressFr || undefined,
      address: fallbackAddr || undefined,
      addressFr: site.settings.addressFr || undefined,
      addressAr: site.settings.addressAr || undefined,
      phone: site.settings.phone || undefined,
      lat: Number.NaN,
      lng: Number.NaN,
      isPrimary: true,
      pinKind: 'branch',
    },
  ];
}

export function extractTeamFromSite(site: BusinessSiteRecord): SiteTeamMemberRecord[] {
  const explicit = Array.isArray(site.draftContent.teamMembers)
    ? site.draftContent.teamMembers.filter((m) => m && m.name && m.isVisible !== false)
    : [];
  if (explicit.length > 0) {
    return explicit;
  }
  const legacy = Array.isArray(site.draftContent.practitionerList)
    ? site.draftContent.practitionerList
    : [];
  return legacy
    .filter((p) => p && p.name)
    .map((p, idx) => ({
      id: p.staffId || `prac-${idx}`,
      staffId: p.staffId,
      name: p.name,
      roleFr: p.specialtyFr || '',
      roleAr: p.specialtyAr || '',
      avatarUrl: p.avatarUrl,
      isVisible: true,
    }));
}

export function hasCollectionSectionContent(
  mod: Pick<SiteModuleConfig, 'id' | 'kind' | 'variant'>,
  site: BusinessSiteRecord
): boolean {
  const custom = (site.draftContent.customSectionsData || {}) as Record<string, unknown>;
  const visibleCatalog = (site.catalogItems || []).filter((i) => i.isVisible !== false);
  const visibleShowcase = (site.showcaseItems || []).filter((i) => i.isVisible !== false);
  const lang: WebsiteLanguage = site.defaultLang || 'fr';

  switch (mod.kind) {
    case 'header':
    case 'hero':
    case 'form':
    case 'tracker':
    case 'availability_calendar':
    case 'final_cta':
    case 'footer':
      return true;
    case 'feature_cards': {
      const key = getFeatureCardsCustomKey(mod);
      if (Array.isArray(custom[key]) && (custom[key] as unknown[]).length > 0) return true;
      return (
        resolveFeatureCards({
          category: site.context,
          mod,
          customSections: custom,
          visibleCatalog,
          lang,
        }).length > 0
      );
    }
    case 'plans':
      return (
        (Array.isArray(custom.plans) && custom.plans.length > 0) ||
        resolvePlansData({
          category: site.context,
          customSections: custom,
          visibleCatalog,
          lang,
          defaultCurrency: visibleCatalog[0]?.currency || 'DZD',
        }).length > 0
      );
    case 'listings':
      return (
        resolveListingCatalogItems(site.context, visibleCatalog, mod).length > 0 ||
        visibleShowcase.length > 0
      );
    case 'price_list':
      return (
        (Array.isArray(custom.priceRows) && custom.priceRows.length > 0) ||
        resolvePriceListCatalogItems(site.context, visibleCatalog).length > 0
      );
    case 'schedule':
      return Array.isArray(custom.scheduleSlots) && custom.scheduleSlots.length > 0;
    case 'steps':
      return Array.isArray(custom.steps) && custom.steps.length > 0;
    case 'milestones':
      return Array.isArray(custom.milestones) && custom.milestones.length > 0;
    case 'stats':
      return Array.isArray(custom.stats) && custom.stats.length > 0;
    case 'testimonials':
      return Array.isArray(custom.testimonials) && custom.testimonials.length > 0;
    case 'faq':
      return Array.isArray(custom.faqs) && custom.faqs.length > 0;
    case 'logo_strip':
      return Array.isArray(custom.logoStrip) && custom.logoStrip.length > 0;
    case 'gallery':
      return (
        visibleShowcase.length > 0 ||
        (Array.isArray(custom.galleryLabels) && custom.galleryLabels.length > 0)
      );
    case 'team':
      return extractTeamFromSite(site).length > 0;
    case 'visit': {
      const locs = extractLocationsFromSite(site);
      const hasHours =
        (Array.isArray(custom.hoursLines) && custom.hoursLines.length > 0) ||
        Boolean(site.settings.hours && Object.keys(site.settings.hours).length > 0);
      return locs.length > 0 || hasHours || Boolean(site.settings.phone || site.settings.email);
    }
    default:
      return true;
  }
}
