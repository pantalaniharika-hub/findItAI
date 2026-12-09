import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPublicSupabaseEnv } from '@/lib/env';

/** Returns a browser Supabase client, or `null` when public env vars are unconfigured. */
export function createClientOrNull(): SupabaseClient | null {
  const { url, anonKey, configured } = getPublicSupabaseEnv();
  if (!configured) return null;
  return createBrowserClient(url, anonKey);
}

/** Returns a browser Supabase client or throws when env vars are missing. */
export function createClient(): SupabaseClient {
  const client = createClientOrNull();
  if (!client) {
    throw new Error(
      'Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are not configured.',
    );
  }
  return client;
}
