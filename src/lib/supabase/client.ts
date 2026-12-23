import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { createTrackedFetch } from './networkHealth';

const metaEnv = typeof import.meta !== 'undefined' ? (import.meta as any).env : undefined;
const supabaseUrl = metaEnv?.VITE_SUPABASE_URL || '';
const supabaseAnonKey = metaEnv?.VITE_SUPABASE_ANON_KEY || '';


export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    supabaseAnonKey.length > 10
  );
};

export const isUuid = (id: string | null | undefined): boolean => {
  if (!id) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
};

function mix32(h: number): number {
  let x = h | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

function deterministic128Hex(input: string): string {
  // Four independent FNV-1a + Murmur3 finalizer lanes over UTF-16 code units
  // to eliminate 32-bit collision risk while staying synchronous and dep-free.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x243f6a88;
  let h4 = 0x85a308d3;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    const low = ch & 0xff;
    const high = (ch >>> 8) & 0xff;
    h1 = Math.imul(h1 ^ low, 0x01000193);
    h1 = Math.imul(h1 ^ high, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i * 31), 0x85ebca6b);
    h3 = Math.imul(h3 ^ ((ch << 5) | (i & 0x1f)), 0xc2b2ae35);
    h4 = Math.imul(h4 ^ (ch + Math.imul(i + 1, 0x27d4eb2d)), 0x165667b1);
  }
  const len = input.length;
  const p1 = mix32(h1 ^ len);
  const p2 = mix32(h2 ^ (len << 8) ^ h1);
  const p3 = mix32(h3 ^ (len << 16) ^ h2);
  const p4 = mix32(h4 ^ (len << 24) ^ h3);
  return (
    p1.toString(16).padStart(8, '0') +
    p2.toString(16).padStart(8, '0') +
    p3.toString(16).padStart(8, '0') +
    p4.toString(16).padStart(8, '0')
  );
}

export const toValidUuid = (
  id: string | null | undefined,
  fallbackSeed = '00000000-0000-4000-8000-000000000001'
): string => {
  if (id && isUuid(id)) return id;
  if (!id) return fallbackSeed;
  const hex = deterministic128Hex(id);
  const part1 = hex.slice(0, 8);
  const part2 = hex.slice(8, 12);
  // Stamp RFC 4122 version 5 nibble and variant 10xx nibble (8, 9, a, or b)
  const part3 = `5${hex.slice(13, 16)}`;
  const variantNibble = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const part4 = `${variantNibble}${hex.slice(17, 20)}`;
  const part5 = hex.slice(20, 32);
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
};

export type SupabaseConnectionState = 'connected' | 'connecting' | 'offline' | 'unconfigured';

let cachedClient: SupabaseClient<Database> | null = null;

export const getSupabaseClient = (): SupabaseClient<Database> | null => {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!cachedClient) {
    try {
      cachedClient = createClient<Database>(supabaseUrl, supabaseAnonKey, {
        global:
          typeof globalThis.fetch === 'function'
            ? { fetch: createTrackedFetch(globalThis.fetch.bind(globalThis)) }
            : undefined,
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      });
    } catch (err) {
      console.warn('[Atrium Supabase] Failed to initialize client:', err);
      return null;
    }
  }
  return cachedClient;
};

// Export singleton instance or null
export const supabase = getSupabaseClient();
