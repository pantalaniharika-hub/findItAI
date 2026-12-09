import type { User } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AppError } from '@/lib/api/response';

/**
 * Guarantees a `profiles` row exists for the authenticated Supabase user
 * alongside the `on_auth_user_created` Postgres trigger.
 */
export async function ensureUserProfile(user: User): Promise<void> {
  const { supabaseUrl, supabaseServiceRoleKey } = getServerEnv();
  if (!supabaseUrl || !supabaseServiceRoleKey) return;

  const admin = createAdminSupabaseClient();
  const fullName =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    user.email?.split('@')[0] ??
    'FindIt User';

  const avatarUrl =
    (user.user_metadata?.avatar_url as string | undefined) ??
    (user.user_metadata?.picture as string | undefined) ??
    null;

  await admin.from('profiles').upsert(
    {
      id: user.id,
      email: user.email ?? '',
      full_name: fullName,
      avatar_url: avatarUrl,
    },
    { onConflict: 'id', ignoreDuplicates: true },
  );
}

/**
 * Shared server helper to authenticate the current request user via Supabase SSR.
 * Throws `AppError(401)` if unauthenticated.
 */
export async function requireAuthenticatedUser() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
  }
  return { supabase, user };
}

/**
 * Shared server helper to check whether a given user ID holds the `admin` role.
 */
export async function isUserAdmin(userId: string): Promise<boolean> {
  const admin = createAdminSupabaseClient();
  const { data } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle();
  return data?.role === 'admin';
}
