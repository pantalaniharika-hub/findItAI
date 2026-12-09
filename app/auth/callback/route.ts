import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ensureUserProfile } from '@/lib/supabase/profile';

/**
 * Exchanges the Supabase OAuth PKCE code for a session cookie, guarantees a profile row,
 * and redirects to `/dashboard` (or `/login?error=auth_failed` on failure).
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error_description') || searchParams.get('error');

  if (oauthError || !code) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(`${origin}/login?error=auth_failed`);
    }

    if (data.user) {
      await ensureUserProfile(data.user).catch(() => undefined);
    }

    return NextResponse.redirect(`${origin}/dashboard`);
  } catch {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }
}
