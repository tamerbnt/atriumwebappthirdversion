import React, { useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  openDesktopUpgradeModalAction,
  selectCurrentBusinessFromState,
  shallowEqualObjects,
  useAtriumSelector,
} from '../../services/store';
import { resolveMembershipUpgradeContext } from '../../utils/membershipUpgradeContext';

export interface SidebarMembershipCardProps {
  onOpenUpgrade?: () => void;
}

export const SidebarMembershipCard: React.FC<SidebarMembershipCardProps> = React.memo(
  ({ onOpenUpgrade }) => {
    const {
      subscription,
      businesses,
      branches,
      devices,
      staff,
      currentBusiness,
      language,
    } = useAtriumSelector(
      (s) => ({
        subscription: s.subscription,
        businesses: s.businesses,
        branches: s.branches,
        devices: s.devices,
        staff: s.staff,
        currentBusiness: selectCurrentBusinessFromState(s),
        language: s.language,
      }),
      shallowEqualObjects
    );

    const ctx = useMemo(
      () =>
        resolveMembershipUpgradeContext({
          subscription,
          businesses,
          branches,
          devices,
          staff,
          category: currentBusiness?.category || 'membership_session',
          reason: 'general',
          language,
        }),
      [subscription, businesses, branches, devices, staff, currentBusiness?.category, language]
    );

    const handleClick = () => {
      if (onOpenUpgrade) {
        onOpenUpgrade();
        return;
      }
      openDesktopUpgradeModalAction(ctx.bottleneckReason);
    };

    return (
      <div
        data-membership-card-wrap="true"
        className="w-full pb-[10px] mb-[8px] border-b border-[var(--hero-line)]"
      >
        <button
          type="button"
          data-no-liquid="true"
          data-membership-card="true"
          data-membership-tier={ctx.currentTier}
          data-sound="select"
          onClick={handleClick}
          aria-label={`${ctx.sidebarKicker} — ${ctx.sidebarTitle}. ${ctx.sidebarSubtitle}`}
          title={`${ctx.sidebarTitle} · ${ctx.sidebarSubtitle}`}
          className="group relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[12px] border border-[var(--hero-line)] bg-[var(--rail-h)] hover:bg-white/[0.08] hover:border-white/20 text-left rtl:text-right cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
        >
          <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
            <span className="flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className="shrink-0 w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: ctx.accentHex }}
              />
              <span className="t-label font-semibold leading-[17px] tracking-[-0.015em] rtl:tracking-normal text-[var(--rail-ict)] truncate">
                {ctx.sidebarTitle}
              </span>
            </span>
            <span className="t-cap font-normal leading-[16px] text-[var(--rail-ic)] opacity-80 tabular-nums truncate ps-3">
              {ctx.sidebarKicker} · {ctx.sidebarSubtitle}
            </span>
          </span>

          <ArrowUpRight
            size={15}
            strokeWidth={1.8}
            aria-hidden="true"
            className="shrink-0 text-[var(--rail-ic)] group-hover:text-[var(--rail-ict)] transition-all duration-200 ease-out group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover:-translate-x-[1.5px]"
          />
        </button>
      </div>
    );
  }
);
SidebarMembershipCard.displayName = 'SidebarMembershipCard';
