import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv } from '@/lib/env';

/** Creates a cookie-bound Supabase SSR client for API route handlers and Server Components. */
export async function createServerSupabaseClient(): Promise<SupabaseClient> {
  const { url, anonKey, configured } = getPublicSupabaseEnv();
  if (!configured) {
    throw new Error('Supabase server environment variables are not configured.');
  }
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called inside a Server Component; middleware or route handler handles cookie refresh.
        }
      },
    },
  });
}
