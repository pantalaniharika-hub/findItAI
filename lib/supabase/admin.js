import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env';

export function createAdminSupabaseClient() {
    if (typeof window !== 'undefined') {
        throw new Error('createAdminSupabaseClient cannot be called in the browser.');
    }
    const env = getServerEnv();
    if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
        throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in server environment.');
    }
    return createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
}
