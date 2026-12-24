import { getLocalStorageItem, setLocalStorageItem } from '../../../config/localStorageRegistry';
import type { Member } from '../../../types';

export const MEMBER_SAVED_FILTERS_STORAGE_KEY = 'atrium_member_saved_filters_v1';
export const MEMBER_ROW_PREFS_STORAGE_KEY = 'atrium_member_row_prefs_v1';
export const SAVED_FILTER_VALUE_PREFIX = 'saved:';
export const MAX_SAVED_MEMBER_FILTERS = 4;
export const MAX_SAVED_FILTER_NAME_LENGTH = 24;

export interface MemberFilterCriteria {
  statusFilter: string;
  genderFilter: string;
  ageGroupFilter: string;
  planFilter: string;
  branchFilter: string;
}

export interface SavedMemberFilter {
  id: string;
  name: string;
  criteria: MemberFilterCriteria;
  createdAt: number;
}

export interface PreparedMemberFilterable {
  member: Member;
  daysRemaining: number;
  age: number | null;
  branchName: string;
}

export const DEFAULT_MEMBER_FILTER_CRITERIA: MemberFilterCriteria = {
  statusFilter: 'All',
  genderFilter: 'All',
  ageGroupFilter: 'All',
  planFilter: 'All',
  branchFilter: 'All',
};

export function isSavedFilterValue(value: string): boolean {
  return value.startsWith(SAVED_FILTER_VALUE_PREFIX);
}

export function normalizeSavedFilterName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_SAVED_FILTER_NAME_LENGTH);
}

export function isDefaultFilterCriteria(criteria: MemberFilterCriteria): boolean {
  return (
    criteria.statusFilter === 'All' &&
    criteria.genderFilter === 'All' &&
    criteria.ageGroupFilter === 'All' &&
    criteria.planFilter === 'All' &&
    criteria.branchFilter === 'All'
  );
}

export function areFilterCriteriaEqual(a: MemberFilterCriteria, b: MemberFilterCriteria): boolean {
  return (
    a.statusFilter === b.statusFilter &&
    a.genderFilter === b.genderFilter &&
    a.ageGroupFilter === b.ageGroupFilter &&
    a.planFilter === b.planFilter &&
    a.branchFilter === b.branchFilter
  );
}

function generateSavedFilterId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${SAVED_FILTER_VALUE_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
    }
  } catch {
    // Fallback below
  }
  return `${SAVED_FILTER_VALUE_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function isValidCriteria(value: unknown): value is MemberFilterCriteria {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.statusFilter === 'string' &&
    typeof v.genderFilter === 'string' &&
    typeof v.ageGroupFilter === 'string' &&
    typeof v.planFilter === 'string' &&
    typeof v.branchFilter === 'string'
  );
}

function readAllSavedFiltersMap(): Record<string, SavedMemberFilter[]> {
  const raw = getLocalStorageItem(MEMBER_SAVED_FILTERS_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, SavedMemberFilter[]>;
  } catch {
    return {};
  }
}

export function buildSavedFiltersScopeKey(
  businessId?: string | null,
  userId?: string | null,
  category?: string | null
): string {
  const b = (businessId || 'default').trim() || 'default';
  const u = (userId || 'anon').trim() || 'anon';
  const c = category ? category.trim() : '';
  return c ? `${c}::${b}::${u}` : `${b}::${u}`;
}

export function loadSavedMemberFilters(scopeKey: string): SavedMemberFilter[] {
  const map = readAllSavedFiltersMap();
  const rawList = map[scopeKey];
  if (!Array.isArray(rawList)) return [];

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const cleaned: SavedMemberFilter[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<SavedMemberFilter>;
    if (typeof candidate.id !== 'string' || !isSavedFilterValue(candidate.id)) continue;
    if (seenIds.has(candidate.id)) continue;
    const name = typeof candidate.name === 'string' ? normalizeSavedFilterName(candidate.name) : '';
    if (!name) continue;
    const nameKey = name.toLowerCase();
    if (seenNames.has(nameKey)) continue;
    if (!isValidCriteria(candidate.criteria)) continue;
    if (isDefaultFilterCriteria(candidate.criteria)) continue;

    seenIds.add(candidate.id);
    seenNames.add(nameKey);
    cleaned.push({
      id: candidate.id,
      name,
      criteria: {
        statusFilter: candidate.criteria.statusFilter,
        genderFilter: candidate.criteria.genderFilter,
        ageGroupFilter: candidate.criteria.ageGroupFilter,
        planFilter: candidate.criteria.planFilter,
        branchFilter: candidate.criteria.branchFilter,
      },
      createdAt: typeof candidate.createdAt === 'number' && Number.isFinite(candidate.createdAt)
        ? candidate.createdAt
        : Date.now(),
    });

    if (cleaned.length >= MAX_SAVED_MEMBER_FILTERS) break;
  }

  return cleaned;
}

export function persistSavedMemberFilters(scopeKey: string, list: SavedMemberFilter[]): void {
  const map = readAllSavedFiltersMap();
  if (list.length === 0) {
    delete map[scopeKey];
  } else {
    map[scopeKey] = list.slice(0, MAX_SAVED_MEMBER_FILTERS);
  }
  setLocalStorageItem(MEMBER_SAVED_FILTERS_STORAGE_KEY, JSON.stringify(map));
}

export function createSavedMemberFilter(
  name: string,
  criteria: MemberFilterCriteria
): SavedMemberFilter {
  return {
    id: generateSavedFilterId(),
    name: normalizeSavedFilterName(name),
    criteria: {
      statusFilter: criteria.statusFilter,
      genderFilter: criteria.genderFilter,
      ageGroupFilter: criteria.ageGroupFilter,
      planFilter: criteria.planFilter,
      branchFilter: criteria.branchFilter,
    },
    createdAt: Date.now(),
  };
}

export function matchesAgeBucket(age: number | null, bucket: string): boolean {
  if (bucket === 'All') return true;
  if (bucket === 'unspecified') return age === null;
  if (age === null) return false;
  if (bucket === 'under18') return age < 18;
  if (bucket === '18-25') return age >= 18 && age <= 25;
  if (bucket === '26-40') return age >= 26 && age <= 40;
  if (bucket === '41-60') return age >= 41 && age <= 60;
  if (bucket === 'over60') return age > 60;
  return true;
}

export function matchesMemberFilterCriteria(
  item: PreparedMemberFilterable,
  criteria: MemberFilterCriteria,
  expiryWarningDays: number
): boolean {
  const { member } = item;
  if (criteria.statusFilter !== 'All') {
    if (criteria.statusFilter === 'Active' && member.status !== 'Active') return false;
    if (criteria.statusFilter === 'Frozen' && member.status !== 'Frozen') return false;
    if (criteria.statusFilter === 'Expired' && member.status !== 'Expired') return false;
    if (
      criteria.statusFilter === 'Expiring' &&
      (item.daysRemaining > expiryWarningDays || item.daysRemaining <= 0)
    ) {
      return false;
    }
    if (
      criteria.statusFilter === 'Archived' &&
      member.status !== 'Banned' &&
      member.status !== 'Suspended'
    ) {
      return false;
    }
  }
  if (criteria.planFilter !== 'All') {
    if (
      member.membershipPlanId !== criteria.planFilter &&
      member.membershipPlanName !== criteria.planFilter
    ) {
      return false;
    }
  }
  if (criteria.branchFilter !== 'All' && item.branchName !== criteria.branchFilter) {
    return false;
  }
  if (criteria.genderFilter !== 'All') {
    if (criteria.genderFilter === 'Other') {
      if (member.gender === 'Male' || member.gender === 'Female') return false;
    } else if (member.gender !== criteria.genderFilter) {
      return false;
    }
  }
  if (criteria.ageGroupFilter !== 'All' && !matchesAgeBucket(item.age, criteria.ageGroupFilter)) {
    return false;
  }
  return true;
}

export function countMembersMatchingCriteria(
  items: readonly PreparedMemberFilterable[],
  criteria: MemberFilterCriteria,
  expiryWarningDays: number
): number {
  let count = 0;
  for (let i = 0; i < items.length; i++) {
    if (matchesMemberFilterCriteria(items[i], criteria, expiryWarningDays)) {
      count++;
    }
  }
  return count;
}

export function summarizeFilterCriteria(
  criteria: MemberFilterCriteria,
  language: string,
  planLabel?: string
): string {
  const parts: string[] = [];
  if (criteria.statusFilter !== 'All') {
    const map: Record<string, string> =
      language === 'ar'
        ? { Active: 'نشط', Expiring: 'قريب الانتهاء', Frozen: 'مجمد', Expired: 'منتهي', Archived: 'مؤرشف' }
        : language === 'fr'
        ? { Active: 'Actifs', Expiring: 'Imminent', Frozen: 'Gelés', Expired: 'Expirés', Archived: 'Archivés' }
        : { Active: 'Active', Expiring: 'Expiring', Frozen: 'Frozen', Expired: 'Expired', Archived: 'Archived' };
    parts.push(map[criteria.statusFilter] || criteria.statusFilter);
  }
  if (criteria.genderFilter !== 'All') {
    const map: Record<string, string> =
      language === 'ar'
        ? { Male: 'ذكور', Female: 'إناث', Other: 'آخر' }
        : language === 'fr'
        ? { Male: 'Hommes', Female: 'Femmes', Other: 'Autre' }
        : { Male: 'Male', Female: 'Female', Other: 'Other' };
    parts.push(map[criteria.genderFilter] || criteria.genderFilter);
  }
  if (criteria.ageGroupFilter !== 'All') {
    parts.push(criteria.ageGroupFilter);
  }
  if (criteria.planFilter !== 'All') {
    parts.push(planLabel || criteria.planFilter);
  }
  if (criteria.branchFilter !== 'All') {
    parts.push(criteria.branchFilter);
  }
  return parts.join(' · ');
}

export interface MemberRowPrefs {
  pinnedIds: string[];
  favoriteIds: string[];
}

function readAllMemberRowPrefsMap(): Record<string, MemberRowPrefs> {
  const raw = getLocalStorageItem(MEMBER_ROW_PREFS_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, MemberRowPrefs>;
  } catch {
    return {};
  }
}

export function loadMemberRowPrefs(scopeKey: string): {
  pinnedIds: Set<string>;
  favoriteIds: Set<string>;
} {
  const map = readAllMemberRowPrefsMap();
  const entry = map[scopeKey];
  const pinnedIds = new Set<string>(
    Array.isArray(entry?.pinnedIds)
      ? entry.pinnedIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : []
  );
  const favoriteIds = new Set<string>(
    Array.isArray(entry?.favoriteIds)
      ? entry.favoriteIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : []
  );
  return { pinnedIds, favoriteIds };
}

export function persistMemberRowPrefs(
  scopeKey: string,
  pinnedIds: ReadonlySet<string>,
  favoriteIds: ReadonlySet<string>
): void {
  const map = readAllMemberRowPrefsMap();
  if (pinnedIds.size === 0 && favoriteIds.size === 0) {
    delete map[scopeKey];
  } else {
    map[scopeKey] = {
      pinnedIds: Array.from(pinnedIds),
      favoriteIds: Array.from(favoriteIds),
    };
  }
  setLocalStorageItem(MEMBER_ROW_PREFS_STORAGE_KEY, JSON.stringify(map));
}
