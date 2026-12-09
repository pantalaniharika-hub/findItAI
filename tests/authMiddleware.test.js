import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
describe('Auth Middleware Session Guard', () => {
    it('redirects unauthenticated /dashboard requests to /login when Supabase is unconfigured', async () => {
        const req = new NextRequest('http://localhost:3000/dashboard');
        const res = await updateSession(req);
        expect(res.status).toBe(307);
        expect(res.headers.get('location')).toContain('/login');
    });
    it('allows /login to render without redirect loop when unconfigured', async () => {
        const req = new NextRequest('http://localhost:3000/login');
        const res = await updateSession(req);
        expect(res.status).toBe(200);
    });
});
