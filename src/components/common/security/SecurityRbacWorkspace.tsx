import React from 'react';
import { useAtriumSelector } from '../../../services/store';
import { SecurityAuthPolicyTab } from './SecuritySecondaryTabs';

interface SecurityRbacWorkspaceProps {
  isViewOnly?: boolean;
  focusSection?: string | null;
  onClearFocus?: () => void;
}

export const SecurityRbacWorkspace: React.FC<SecurityRbacWorkspaceProps> = ({
  isViewOnly = false,
}) => {
  const language = useAtriumSelector((s) => s.language);

  return (
    <div className="flex flex-col gap-[var(--card-gap,12px)]">
      <SecurityAuthPolicyTab language={language} isViewOnly={Boolean(isViewOnly)} />
    </div>
  );
};
