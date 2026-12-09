import { createBrowserClient } from '@supabase/ssr';
import { getPublicSupabaseEnv } from '@/lib/env';

export function createClientOrNull() {
    const { url, anonKey, configured } = getPublicSupabaseEnv();
    if (!configured)
        return null;
    return createBrowserClient(url, anonKey);
}

export function createClient() {
    const client = createClientOrNull();
    if (!client) {
        throw new Error('Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are not configured.');
    }
    return client;
}
