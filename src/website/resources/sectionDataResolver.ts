import type {
  BusinessCategory,
  SiteCatalogItem,
  SiteModuleConfig,
  WebsiteLanguage,
} from '../../types';

export interface FeatureCardEntry {
  id?: string;
  title: string;
  desc: string;
  tag?: string;
}

export interface PlanEntry {
  id?: string;
  title: string;
  price: number;
  yearlyPrice?: number;
  currency?: string;
  perks?: string[];
  highlighted?: boolean;
}

export function resolveFeatureCards(params: {
  category: BusinessCategory;
  mod: SiteModuleConfig;
  customSections?: Record<string, unknown>;
  visibleCatalog?: SiteCatalogItem[];
  lang: WebsiteLanguage;
}): FeatureCardEntry[] {
  const raw = params.customSections?.featureCards;
  if (Array.isArray(raw) && raw.length > 0) {
    return raw as FeatureCardEntry[];
  }
  return [];
}

export function resolvePlansData(params: {
  category: BusinessCategory;
  customSections?: Record<string, unknown>;
  visibleCatalog?: SiteCatalogItem[];
  lang: WebsiteLanguage;
  defaultCurrency?: string;
}): PlanEntry[] {
  const raw = params.customSections?.plans;
  if (Array.isArray(raw) && raw.length > 0) {
    return raw as PlanEntry[];
  }
  return [];
}

export function resolveListingCatalogItems(
  _category: BusinessCategory,
  visibleCatalog: SiteCatalogItem[],
  _mod?: SiteModuleConfig
): SiteCatalogItem[] {
  return Array.isArray(visibleCatalog) ? visibleCatalog : [];
}

export function resolvePriceListCatalogItems(
  _category: BusinessCategory,
  visibleCatalog: SiteCatalogItem[]
): SiteCatalogItem[] {
  return Array.isArray(visibleCatalog) ? visibleCatalog : [];
}
