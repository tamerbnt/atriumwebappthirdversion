import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export interface DashboardLayoutPrefs {
  order: string[];
  hidden: string[];
}

export interface RegisteredDashboardPod {
  id: string;
  title: string;
}

export interface DashboardPodEntry {
  id: string;
  title: string;
  hidden: boolean;
  orderIndex: number;
}

const LAYOUT_STORAGE_PREFIX = 'atrium_dashboard_layout_v1:';
const FILTER_STORAGE_PREFIX = 'atrium_dashboard_filters_v1:';
const PREVIEW_STORAGE_KEY = 'atrium_dashboard_preview_v1';

function readPreviewMockData(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

function writePreviewMockData(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PREVIEW_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

type FilterResetListener = () => void;
const filterResetListeners = new Map<string, Set<FilterResetListener>>();

export function getDashboardFilterStorageKey(dashboardKey: string): string {
  return `${FILTER_STORAGE_PREFIX}${dashboardKey}`;
}

export function subscribeDashboardFilterReset(
  dashboardKey: string,
  listener: FilterResetListener
): () => void {
  let set = filterResetListeners.get(dashboardKey);
  if (!set) {
    set = new Set();
    filterResetListeners.set(dashboardKey, set);
  }
  set.add(listener);
  return () => {
    const current = filterResetListeners.get(dashboardKey);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      filterResetListeners.delete(dashboardKey);
    }
  };
}

function emitDashboardFilterReset(dashboardKey: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(getDashboardFilterStorageKey(dashboardKey));
    }
  } catch {
    // Ignore storage access errors
  }
  const set = filterResetListeners.get(dashboardKey);
  if (!set) return;
  set.forEach((listener) => listener());
}

function hasSavedFilters(dashboardKey: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(getDashboardFilterStorageKey(dashboardKey)) !== null;
  } catch {
    return false;
  }
}

function readLayoutPrefs(dashboardKey: string): DashboardLayoutPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { order: [], hidden: [] };
    }
    const raw = window.localStorage.getItem(`${LAYOUT_STORAGE_PREFIX}${dashboardKey}`);
    if (!raw) return { order: [], hidden: [] };
    const parsed = JSON.parse(raw) as Partial<DashboardLayoutPrefs>;
    return {
      order: Array.isArray(parsed.order)
        ? parsed.order.filter((v): v is string => typeof v === 'string' && v.length > 0)
        : [],
      hidden: Array.isArray(parsed.hidden)
        ? parsed.hidden.filter((v): v is string => typeof v === 'string' && v.length > 0)
        : [],
    };
  } catch {
    return { order: [], hidden: [] };
  }
}

function writeLayoutPrefs(dashboardKey: string, prefs: DashboardLayoutPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (prefs.order.length === 0 && prefs.hidden.length === 0) {
      window.localStorage.removeItem(`${LAYOUT_STORAGE_PREFIX}${dashboardKey}`);
    } else {
      window.localStorage.setItem(`${LAYOUT_STORAGE_PREFIX}${dashboardKey}`, JSON.stringify(prefs));
    }
  } catch {
    // Ignore quota / privacy mode errors
  }
}

function computeOrderedIds(
  registeredOrder: string[],
  savedOrder: string[]
): string[] {
  const registeredSet = new Set(registeredOrder);
  const result: string[] = [];
  for (const id of savedOrder) {
    if (registeredSet.has(id) && !result.includes(id)) {
      result.push(id);
    }
  }
  for (const id of registeredOrder) {
    if (!result.includes(id)) {
      result.push(id);
    }
  }
  return result;
}

export interface DashboardLayoutContextValue {
  dashboardKey: string;
  pods: DashboardPodEntry[];
  visiblePodCount: number;
  registerPod: (id: string, title: string) => void;
  unregisterPod: (id: string) => void;
  getPodOrderIndex: (id: string) => number;
  isPodHidden: (id: string) => boolean;
  togglePodVisibility: (id: string) => void;
  movePod: (id: string, direction: 'up' | 'down') => void;
  setPodOrder: (nextIds: string[]) => void;
  resetAll: () => void;
  hasCustomizations: boolean;
  previewMockData: boolean;
  togglePreviewMockData: () => void;
  isCustomizeOpen: boolean;
  openCustomize: () => void;
  closeCustomize: () => void;
}

const DashboardLayoutContext = createContext<DashboardLayoutContextValue | null>(null);

export interface DashboardLayoutProviderProps {
  dashboardKey: string;
  children: React.ReactNode;
}

export const DashboardLayoutProvider: React.FC<DashboardLayoutProviderProps> = ({
  dashboardKey,
  children,
}) => {
  const [prefs, setPrefs] = useState<DashboardLayoutPrefs>(() => readLayoutPrefs(dashboardKey));
  const [registered, setRegistered] = useState<RegisteredDashboardPod[]>([]);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [previewMockData, setPreviewMockData] = useState<boolean>(() => readPreviewMockData());
  const prevKeyRef = useRef(dashboardKey);

  useEffect(() => {
    if (prevKeyRef.current !== dashboardKey) {
      prevKeyRef.current = dashboardKey;
      setPrefs(readLayoutPrefs(dashboardKey));
      setRegistered([]);
      setIsCustomizeOpen(false);
    }
  }, [dashboardKey]);

  const updatePrefs = useCallback(
    (updater: (prev: DashboardLayoutPrefs) => DashboardLayoutPrefs) => {
      setPrefs((prev) => {
        const next = updater(prev);
        writeLayoutPrefs(dashboardKey, next);
        return next;
      });
    },
    [dashboardKey]
  );

  const registerPod = useCallback((id: string, title: string) => {
    if (!id) return;
    setRegistered((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) {
        return [...prev, { id, title }];
      }
      if (prev[idx].title === title) return prev;
      const next = prev.slice();
      next[idx] = { id, title };
      return next;
    });
  }, []);

  const unregisterPod = useCallback((id: string) => {
    if (!id) return;
    setRegistered((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) return prev;
      return prev.filter((p) => p.id !== id);
    });
  }, []);

  const registeredIds = useMemo(() => registered.map((p) => p.id), [registered]);
  const titleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pod of registered) {
      map.set(pod.id, pod.title);
    }
    return map;
  }, [registered]);

  const orderedIds = useMemo(
    () => computeOrderedIds(registeredIds, prefs.order),
    [registeredIds, prefs.order]
  );

  const hiddenSet = useMemo(() => new Set(prefs.hidden), [prefs.hidden]);

  const pods = useMemo<DashboardPodEntry[]>(
    () =>
      orderedIds.map((id, idx) => ({
        id,
        title: titleMap.get(id) ?? id,
        hidden: hiddenSet.has(id),
        orderIndex: idx + 1,
      })),
    [orderedIds, titleMap, hiddenSet]
  );

  const visiblePodCount = useMemo(
    () => pods.filter((p) => !p.hidden).length,
    [pods]
  );

  const getPodOrderIndex = useCallback(
    (id: string) => {
      const idx = orderedIds.indexOf(id);
      return idx === -1 ? 100 : idx + 1;
    },
    [orderedIds]
  );

  const isPodHidden = useCallback((id: string) => hiddenSet.has(id), [hiddenSet]);

  const togglePodVisibility = useCallback(
    (id: string) => {
      updatePrefs((prev) => {
        const isHidden = prev.hidden.includes(id);
        return {
          ...prev,
          hidden: isHidden ? prev.hidden.filter((x) => x !== id) : [...prev.hidden, id],
        };
      });
    },
    [updatePrefs]
  );

  const movePod = useCallback(
    (id: string, direction: 'up' | 'down') => {
      updatePrefs((prev) => {
        const currentOrder = computeOrderedIds(registeredIds, prev.order);
        const index = currentOrder.indexOf(id);
        if (index === -1) return prev;
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= currentOrder.length) return prev;
        const nextOrder = currentOrder.slice();
        const temp = nextOrder[index];
        nextOrder[index] = nextOrder[targetIndex];
        nextOrder[targetIndex] = temp;
        return {
          ...prev,
          order: nextOrder,
        };
      });
    },
    [registeredIds, updatePrefs]
  );

  const setPodOrder = useCallback(
    (nextIds: string[]) => {
      updatePrefs((prev) => {
        const currentOrder = computeOrderedIds(registeredIds, prev.order);
        const merged = computeOrderedIds(currentOrder, nextIds);
        return {
          ...prev,
          order: merged,
        };
      });
    },
    [registeredIds, updatePrefs]
  );

  const togglePreviewMockData = useCallback(() => {
    setPreviewMockData((prev) => {
      const next = !prev;
      writePreviewMockData(next);
      return next;
    });
  }, []);

  const resetAll = useCallback(() => {
    const empty: DashboardLayoutPrefs = { order: [], hidden: [] };
    setPrefs(empty);
    writeLayoutPrefs(dashboardKey, empty);
    emitDashboardFilterReset(dashboardKey);
  }, [dashboardKey]);

  const hasCustomizations = useMemo(() => {
    if (prefs.hidden.length > 0) return true;
    if (prefs.order.length > 0) {
      const defaultOrder = registeredIds;
      const resolved = computeOrderedIds(defaultOrder, prefs.order);
      if (resolved.some((id, idx) => id !== defaultOrder[idx])) return true;
    }
    return hasSavedFilters(dashboardKey);
  }, [prefs, registeredIds, dashboardKey]);

  const openCustomize = useCallback(() => setIsCustomizeOpen(true), []);
  const closeCustomize = useCallback(() => setIsCustomizeOpen(false), []);

  const value = useMemo<DashboardLayoutContextValue>(
    () => ({
      dashboardKey,
      pods,
      visiblePodCount,
      registerPod,
      unregisterPod,
      getPodOrderIndex,
      isPodHidden,
      togglePodVisibility,
      movePod,
      setPodOrder,
      resetAll,
      hasCustomizations,
      previewMockData,
      togglePreviewMockData,
      isCustomizeOpen,
      openCustomize,
      closeCustomize,
    }),
    [
      dashboardKey,
      pods,
      visiblePodCount,
      registerPod,
      unregisterPod,
      getPodOrderIndex,
      isPodHidden,
      togglePodVisibility,
      movePod,
      setPodOrder,
      resetAll,
      hasCustomizations,
      previewMockData,
      togglePreviewMockData,
      isCustomizeOpen,
      openCustomize,
      closeCustomize,
    ]
  );

  return (
    <DashboardLayoutContext.Provider value={value}>
      {children}
    </DashboardLayoutContext.Provider>
  );
};

export function useDashboardLayout(): DashboardLayoutContextValue | null {
  return useContext(DashboardLayoutContext);
}
