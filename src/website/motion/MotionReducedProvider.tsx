import React, { createContext, useContext, useEffect, useState } from 'react';
import { getAppliedMotionTier, subscribeMotionTierChange } from '../../utils/motionCoordinator';

interface WebsiteMotionContextValue {
  reducedMotion: boolean;
}

const WebsiteMotionContext = createContext<WebsiteMotionContextValue>({ reducedMotion: false });

export const MotionReducedProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [reducedMotion, setReducedMotion] = useState<boolean>(
    () => getAppliedMotionTier() === 'off'
  );

  useEffect(() => {
    const unsubscribe = subscribeMotionTierChange((tier) => {
      setReducedMotion(tier === 'off');
    });
    return unsubscribe;
  }, []);

  return (
    <WebsiteMotionContext.Provider value={{ reducedMotion }}>
      {children}
    </WebsiteMotionContext.Provider>
  );
};

export function useWebsiteMotion(): WebsiteMotionContextValue {
  return useContext(WebsiteMotionContext);
}
