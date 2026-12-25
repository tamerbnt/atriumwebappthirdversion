import React, { useCallback, useMemo } from 'react';
import { ScreenKpisDropdown, type ScreenKpiRowItem } from '../../ui/kinetic/ScreenKpisDropdown';

export type MemberKpiFilterStatus = 'Active' | 'Expiring' | 'Frozen' | 'Expired';

export interface MemberKpisDropdownProps {
  language: string;
  membersLabel: string;
  totalCount: number;
  activeCount: number;
  expiringCount: number;
  frozenCount: number;
  expiredCount: number;
  monthlyInflowCount: number;
  expiryWarningDays: number;
  statusFilter: string;
  onToggleFilter: (status: MemberKpiFilterStatus) => void;
  onClearFilter: () => void;
}

export const MemberKpisDropdown: React.FC<MemberKpisDropdownProps> = React.memo(({
  language,
  membersLabel,
  activeCount,
  expiringCount,
  frozenCount,
  expiredCount,
  monthlyInflowCount,
  statusFilter,
  onToggleFilter,
  onClearFilter,
}) => {
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const membersLower = membersLabel.toLowerCase();

  const hasActiveKpiFilter =
    statusFilter === 'Active' ||
    statusFilter === 'Expiring' ||
    statusFilter === 'Frozen' ||
    statusFilter === 'Expired';

  const headerTitle = isAr
    ? `${membersLabel} والتجديد`
    : isFr
    ? `${membersLabel} & Rétention`
    : `${membersLabel} & Retention`;

  const handleActive = useCallback(() => onToggleFilter('Active'), [onToggleFilter]);
  const handleExpiring = useCallback(() => onToggleFilter('Expiring'), [onToggleFilter]);
  const handleFrozen = useCallback(() => onToggleFilter('Frozen'), [onToggleFilter]);
  const handleExpired = useCallback(() => onToggleFilter('Expired'), [onToggleFilter]);

  const primaryRows = useMemo<ScreenKpiRowItem[]>(
    () => [
      {
        id: 'active',
        label: isAr
          ? `قاعدة ${membersLabel} النشطة`
          : isFr
          ? `Base active ${membersLower}`
          : `Active ${membersLabel} Base`,
        value: activeCount,
        tone: 'ok',
        isActive: statusFilter === 'Active',
        onClick: handleActive,
      },
      {
        id: 'expiring',
        label: isAr
          ? 'تنبيهات انتهاء الاشتراك'
          : isFr
          ? 'Alertes de renouvellement'
          : 'Renewal Alert',
        value: expiringCount,
        tone: expiringCount > 0 ? 'warn' : 'neutral',
        isActive: statusFilter === 'Expiring',
        onClick: handleExpiring,
      },
    ],
    [activeCount, expiringCount, handleActive, handleExpiring, isAr, isFr, membersLabel, membersLower, statusFilter]
  );

  const splitRows = useMemo<ScreenKpiRowItem[]>(
    () => [
      {
        id: 'frozen',
        label: isAr ? 'مجمّد' : isFr ? 'Gelés' : 'Frozen',
        value: frozenCount,
        tone: frozenCount > 0 ? 'info' : 'neutral',
        isActive: statusFilter === 'Frozen',
        onClick: handleFrozen,
      },
      {
        id: 'expired',
        label: isAr ? 'منتهي' : isFr ? 'Expirés' : 'Expired',
        value: expiredCount,
        tone: expiredCount > 0 ? 'danger' : 'neutral',
        isActive: statusFilter === 'Expired',
        onClick: handleExpired,
      },
    ],
    [expiredCount, frozenCount, handleExpired, handleFrozen, isAr, isFr, statusFilter]
  );

  const footerRow = useMemo(
    () => ({
      label: isAr
        ? 'الوافدون الجدد شهرياً'
        : isFr
        ? 'Adhésions du mois'
        : 'Monthly Inflow',
      value: `+${monthlyInflowCount}`,
      tone: 'brand' as const,
    }),
    [isAr, isFr, monthlyInflowCount]
  );

  return (
    <ScreenKpisDropdown
      language={language}
      headerTitle={headerTitle}
      primaryRows={primaryRows}
      splitRows={splitRows}
      footerRow={footerRow}
      warningBadgeCount={expiringCount}
      hasActiveFilter={hasActiveKpiFilter}
      onReset={onClearFilter}
      testId="members-kpis-dropdown-trigger"
    />
  );
});

MemberKpisDropdown.displayName = 'MemberKpisDropdown';
