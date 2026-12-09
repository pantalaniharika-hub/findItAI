import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
const OverrideSchema = z.object({
    matchId: z.string().uuid(),
    status: z.enum(['candidate', 'verifying', 'verified', 'rejected', 'returned', 'closed']),
});

async function requireAdmin() {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, } = await supabase.auth.getUser();
    if (!user)
        return { error: 'Unauthorized', status: 401, user: null };
    const admin = createAdminSupabaseClient();
    const { data: profile } = await admin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
    if (profile?.role !== 'admin') {
        return { error: 'Forbidden — staff admin role required', status: 403, user: null };
    }
    return { error: null, status: 200, user, admin };
}

export async function GET() {
    try {
        const auth = await requireAdmin();
        if (!auth.user || !auth.admin) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }
        const [{ data: items }, { data: matches }, { data: verifications }, { data: agentRuns }] = await Promise.all([
            auth.admin
                .from('items')
                .select('id, report_code, type, status, category, title, location_text, event_time, created_at')
                .order('created_at', { ascending: false }),
            auth.admin
                .from('matches')
                .select('*, lost_item:items!matches_lost_item_id_fkey(title, report_code), found_item:items!matches_found_item_id_fkey(title, report_code)')
                .order('created_at', { ascending: false }),
            auth.admin.from('verifications').select('id, match_id, attempts, locked, status'),
            auth.admin
                .from('agent_runs')
                .select('id, agent_name, status, duration_ms, created_at')
                .order('created_at', { ascending: false })
                .limit(20),
        ]);
        return NextResponse.json({
            items: items ?? [],
            matches: matches ?? [],
            verifications: verifications ?? [],
            agentRuns: agentRuns ?? [],
            stats: {
                totalReports: items?.length ?? 0,
                lostCount: items?.filter((i) => i.type === 'lost').length ?? 0,
                foundCount: items?.filter((i) => i.type === 'found').length ?? 0,
                returnedCount: items?.filter((i) => i.status === 'returned' || i.status === 'closed').length ?? 0,
                totalMatches: matches?.length ?? 0,
            },
        });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Admin load failed' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const auth = await requireAdmin();
        if (!auth.user || !auth.admin) {
            return NextResponse.json({ error: auth.error }, { status: auth.status });
        }
        const body = await request.json();
        const parsed = OverrideSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: 'Invalid override request' }, { status: 400 });
        }
        const { matchId, status } = parsed.data;
        const { data: match, error } = await auth.admin
            .from('matches')
            .update({ status })
            .eq('id', matchId)
            .select('id, lost_item_id, found_item_id, status')
            .single();
        if (error || !match) {
            return NextResponse.json({ error: error?.message ?? 'Match not found' }, { status: 404 });
        }
        if (status === 'verified') {
            await auth.admin
                .from('verifications')
                .update({ status: 'passed', locked: false })
                .eq('match_id', matchId);
            await auth.admin
                .from('items')
                .update({ status: 'verified' })
                .in('id', [match.lost_item_id, match.found_item_id]);
        }
        else if (status === 'returned' || status === 'closed') {
            await auth.admin
                .from('items')
                .update({ status })
                .in('id', [match.lost_item_id, match.found_item_id]);
        }
        return NextResponse.json({ ok: true, match });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Override failed' }, { status: 500 });
    }
}
