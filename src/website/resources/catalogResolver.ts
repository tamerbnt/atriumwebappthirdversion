import type { BusinessCategory, BusinessSiteRecord, SiteCatalogItem } from '../../types';

export interface SiteSyncConfig {
  syncPrices: boolean;
  syncStock: boolean;
  syncAvailability: boolean;
  syncTitles: boolean;
}

export function getSiteSyncConfig(site?: Partial<BusinessSiteRecord> | null): SiteSyncConfig {
  const raw = (site?.draftContent as Record<string, unknown> | undefined)?._syncConfig as
    | Partial<SiteSyncConfig>
    | undefined;
  return {
    syncPrices: raw?.syncPrices !== false,
    syncStock: raw?.syncStock !== false,
    syncAvailability: raw?.syncAvailability !== false,
    syncTitles: raw?.syncTitles === true,
  };
}

export function getCatalogSyncKey(item: Pick<SiteCatalogItem, 'sourceTable' | 'sourceId' | 'id'>): string {
  if (item.sourceTable && item.sourceId) {
    return `${item.sourceTable}:${item.sourceId}`;
  }
  return String(item.id || '');
}

export function resolveEffectiveCatalogForSite(site: BusinessSiteRecord): SiteCatalogItem[] {
  const syncCfg = getSiteSyncConfig(site);
  const metaMap = (
    (site?.draftContent as Record<string, unknown> | undefined)?._catalogSyncMeta || {}
  ) as Record<
    string,
    {
      syncEnabled?: boolean;
      priceOnRequestManual?: boolean;
      customTitleAr?: string;
      customTitleFr?: string;
      frozenPriceCentimes?: number;
      frozenStockQty?: number | null;
      frozenAvailable?: boolean;
      frozenPriceOnRequest?: boolean;
    }
  >;

  return (site.catalogItems || []).map((item) => {
    const key = getCatalogSyncKey(item);
    const meta = metaMap[key];
    const itemSyncEnabled =
      typeof item.syncEnabled === 'boolean'
        ? item.syncEnabled
        : typeof meta?.syncEnabled === 'boolean'
          ? meta.syncEnabled
          : true;

    const effectivePrice =
      !itemSyncEnabled && typeof (item.frozenPriceCentimes ?? meta?.frozenPriceCentimes) === 'number'
        ? (item.frozenPriceCentimes ?? meta?.frozenPriceCentimes ?? item.priceCentimes)
        : item.priceCentimes;

    const effectiveStock =
      !itemSyncEnabled && (item.frozenStockQty !== undefined || meta?.frozenStockQty !== undefined)
        ? (item.frozenStockQty !== undefined ? item.frozenStockQty : meta?.frozenStockQty)
        : item.stockQty;

    const effectiveAvailable =
      !itemSyncEnabled && typeof (item.frozenAvailable ?? meta?.frozenAvailable) === 'boolean'
        ? Boolean(item.frozenAvailable ?? meta?.frozenAvailable)
        : item.available;

    const effectivePriceOnRequest =
      typeof (item.priceOnRequestManual ?? meta?.priceOnRequestManual) === 'boolean'
        ? Boolean(item.priceOnRequestManual ?? meta?.priceOnRequestManual)
        : !itemSyncEnabled && typeof (item.frozenPriceOnRequest ?? meta?.frozenPriceOnRequest) === 'boolean'
          ? Boolean(item.frozenPriceOnRequest ?? meta?.frozenPriceOnRequest)
          : item.priceOnRequest;

    return {
      ...item,
      syncEnabled: itemSyncEnabled,
      titleFr: (!syncCfg.syncTitles && (item.customTitleFr || meta?.customTitleFr)) || item.titleFr,
      titleAr: (!syncCfg.syncTitles && (item.customTitleAr || meta?.customTitleAr)) || item.titleAr,
      priceCentimes: effectivePrice,
      stockQty: effectiveStock,
      available: effectiveAvailable,
      priceOnRequest: effectivePriceOnRequest,
      showLiveStock: itemSyncEnabled && syncCfg.syncStock,
    };
  });
}

export function resolveCatalogUnitPriceCentimes(params: {
  item: SiteCatalogItem;
  category?: BusinessCategory;
  tradeVariant?: string;
  quantity?: number;
}): number {
  const { item } = params;
  if (item.priceOnRequest) return 0;
  return Math.max(0, Math.round(Number(item.priceCentimes || 0)));
}
