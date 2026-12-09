import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv } from '@/lib/env';

export async function createServerSupabaseClient() {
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
            setAll(cookiesToSet) {
                try {
                    cookiesToSet.forEach(({ name, value, options }) => {
                        cookieStore.set(name, value, options);
                    });
                }
                catch {
                    // Called inside a Server Component; middleware or route handler handles refresh.
                }
            },
        },
    });
}
