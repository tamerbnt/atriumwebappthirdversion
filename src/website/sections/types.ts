import type {
  BusinessSiteRecord,
  SiteLocationRecord,
  SiteModuleConfig,
  SiteTeamMemberRecord,
} from '../../types';

export function getPrimaryFormTargetId(modules: SiteModuleConfig[]): string {
  const form = modules.find(
    (m) => m.enabled && (String(m.kind).includes('form') || m.id === 'booking_form')
  );
  if (form) return form.id;
  const cta = modules.find((m) => m.id === 'final_cta');
  return cta?.id || 'final_cta';
}

export function hasCollectionSectionContent(
  _mod: SiteModuleConfig,
  _site: BusinessSiteRecord
): boolean {
  return true;
}

export function extractLocationsFromSite(site: BusinessSiteRecord): SiteLocationRecord[] {
  if (Array.isArray(site.draftContent?.locations)) return site.draftContent.locations;
  const raw = site.draftContent?.customSectionsData?.locations;
  return Array.isArray(raw) ? (raw as SiteLocationRecord[]) : [];
}

export function extractTeamFromSite(site: BusinessSiteRecord): SiteTeamMemberRecord[] {
  if (Array.isArray(site.draftContent?.teamMembers)) return site.draftContent.teamMembers;
  const raw = site.draftContent?.customSectionsData?.teamMembers;
  return Array.isArray(raw) ? (raw as SiteTeamMemberRecord[]) : [];
}
