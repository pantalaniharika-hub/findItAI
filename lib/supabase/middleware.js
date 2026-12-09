import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { getPublicSupabaseEnv } from '@/lib/env';
const PROTECTED_PREFIXES = [
    '/dashboard',
    '/report',
    '/items',
    '/matches',
    '/verify',
    '/handovers',
    '/notifications',
    '/admin',
];

function isProtectedPath(pathname) {
    return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function updateSession(request) {
    const { pathname } = request.nextUrl;
    const { url, anonKey, configured } = getPublicSupabaseEnv();
    if (!configured) {
        if (isProtectedPath(pathname)) {
            const loginUrl = request.nextUrl.clone();
            loginUrl.pathname = '/login';
            loginUrl.searchParams.set('error', 'supabase_not_configured');
            return NextResponse.redirect(loginUrl);
        }
        return NextResponse.next({ request });
    }
    let response = NextResponse.next({ request });
    const supabase = createServerClient(url, anonKey, {
        cookies: {
            getAll() {
                return request.cookies.getAll();
            },
            setAll(cookiesToSet) {
                cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
                response = NextResponse.next({ request });
                cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
            },
        },
    });
    const { data: { user }, } = await supabase.auth.getUser();
    if (!user && isProtectedPath(pathname)) {
        const loginUrl = request.nextUrl.clone();
        loginUrl.pathname = '/login';
        return NextResponse.redirect(loginUrl);
    }
    if (user && pathname === '/login') {
        const dashboardUrl = request.nextUrl.clone();
        dashboardUrl.pathname = '/dashboard';
        return NextResponse.redirect(dashboardUrl);
    }
    return response;
}
