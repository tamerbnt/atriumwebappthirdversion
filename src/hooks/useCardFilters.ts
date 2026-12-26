import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChartCardFilter, ChartCardFilterOption } from '@/atrium';
import {
  getDashboardFilterStorageKey,
  subscribeDashboardFilterReset,
} from '../components/common/dashboard/DashboardLayoutContext';

function readStoredFilters<T extends Record<string, string>>(
  storageKey: string | undefined,
  initial: T
): T {
  if (!storageKey) return { ...initial };
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...initial };
    }
    const raw = window.localStorage.getItem(getDashboardFilterStorageKey(storageKey));
    if (!raw) return { ...initial };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return { ...initial };
    const merged: Record<string, string> = { ...initial };
    for (const key of Object.keys(initial)) {
      const candidate = parsed[key];
      if (typeof candidate === 'string' && candidate.length > 0) {
        merged[key] = candidate;
      }
    }
    return merged as T;
  } catch {
    return { ...initial };
  }
}

function writeStoredFilters<T extends Record<string, string>>(
  storageKey: string | undefined,
  values: T
): void {
  if (!storageKey) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(getDashboardFilterStorageKey(storageKey), JSON.stringify(values));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export function useCardFilters<T extends Record<string, string>>(
  initial: T,
  storageKey?: string
) {
  const [filters, setFilters] = useState<T>(() => readStoredFilters(storageKey, initial));
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const storageKeyRef = useRef(storageKey);

  useEffect(() => {
    if (storageKeyRef.current !== storageKey) {
      storageKeyRef.current = storageKey;
      setFilters(readStoredFilters(storageKey, initialRef.current));
    }
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    return subscribeDashboardFilterReset(storageKey, () => {
      setFilters({ ...initialRef.current });
    });
  }, [storageKey]);

  const setFilter = useCallback(
    <K extends keyof T & string>(key: K, value: string) => {
      setFilters((prev) => {
        if (prev[key] === value) return prev;
        const next = { ...prev, [key]: value };
        writeStoredFilters(storageKeyRef.current, next);
        return next;
      });
    },
    []
  );

  const filterCacheRef = useRef<Record<string, ChartCardFilter>>({});
  const handlersRef = useRef<Record<string, (nextId: string) => void>>({});

  const makeFilter = useCallback(
    <K extends keyof T & string>(
      key: K,
      options: ChartCardFilterOption[],
      ariaLabel?: string
    ): ChartCardFilter => {
      const candidate = filters[key] ?? initialRef.current[key] ?? options[0]?.id ?? '';
      const isValidOption =
        options.length === 0 || options.some((opt) => opt.id === candidate);
      const value = isValidOption
        ? candidate
        : initialRef.current[key] && options.some((opt) => opt.id === initialRef.current[key])
        ? initialRef.current[key]
        : options[0]?.id ?? '';
      const cached = filterCacheRef.current[key];
      if (
        cached &&
        cached.value === value &&
        cached.ariaLabel === ariaLabel &&
        cached.options.length === options.length &&
        cached.options.every((opt, i) => opt.id === options[i]?.id && opt.label === options[i]?.label)
      ) {
        return cached;
      }
      let onChange = handlersRef.current[key];
      if (!onChange) {
        onChange = (nextId: string) => setFilter(key, nextId);
        handlersRef.current[key] = onChange;
      }
      const next: ChartCardFilter = {
        options,
        value,
        onChange,
        ariaLabel,
      };
      filterCacheRef.current[key] = next;
      return next;
    },
    [filters, setFilter]
  );

  return { filters, setFilter, makeFilter };
}
