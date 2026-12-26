import React from 'react';
import { KpiSparkCard } from './KpiSparkCard';
import { KpiSparkCardProps } from '../types';

/**
 * Inverse KPI variant where downward changes (e.g. churn, no-shows, overdue count, scrap)
 * represent positive outcomes and upward increases represent regressions.
 */
export const KpiMetricInverseCard: React.FC<KpiSparkCardProps> = React.memo(
  ({
    surface = 'auto',
    inlineDark = false,
    higherIsBetter = false,
    ...rest
  }) => {
    return (
      <KpiSparkCard
        surface={surface}
        inlineDark={inlineDark}
        higherIsBetter={higherIsBetter}
        {...rest}
      />
    );
  }
);

KpiMetricInverseCard.displayName = 'KpiMetricInverseCard';
