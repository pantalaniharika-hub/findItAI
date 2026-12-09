import { getServerEnv } from '@/lib/env';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
/**
 * Guarantees a `profiles` row exists for the authenticated Supabase user
 * (acts as a safety net alongside the `on_auth_user_created` DB trigger).
 */

export async function ensureUserProfile(user) {
    const { supabaseUrl, supabaseServiceRoleKey } = getServerEnv();
    if (!supabaseUrl || !supabaseServiceRoleKey)
        return;
    const admin = createAdminSupabaseClient();
    const fullName = user.user_metadata?.full_name ??
        user.user_metadata?.name ??
        user.email?.split('@')[0] ??
        'FindIt User';
    const avatarUrl = user.user_metadata?.avatar_url ??
        user.user_metadata?.picture ??
        null;
    await admin.from('profiles').upsert({
        id: user.id,
        email: user.email ?? '',
        full_name: fullName,
        avatar_url: avatarUrl,
    }, { onConflict: 'id', ignoreDuplicates: true });
}
