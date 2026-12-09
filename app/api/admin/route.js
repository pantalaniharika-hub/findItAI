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
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Unauthorized', status: 401, user: null };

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

function buildAnalytics(items, matches, handovers) {
  const totalReports = items.length;
  const lostCount = items.filter((i) => i.type === 'lost').length;
  const foundCount = items.filter((i) => i.type === 'found').length;
  const returnedItems = items.filter((i) => i.status === 'returned' || i.status === 'closed');
  const returnedCount = returnedItems.length;
  const returnRate = totalReports > 0 ? Math.round((returnedCount / totalReports) * 100) : 0;

  // Average time to recovery in hours from real timestamps (returned handovers first, else returned items)
  const recoveryDurationsHours = [];
  const returnedHandovers = (handovers ?? []).filter((h) => h.status === 'returned' || h.status === 'closed');
  for (const h of returnedHandovers) {
    const start = Date.parse(h.created_at);
    const end = Date.parse(h.updated_at);
    if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
      recoveryDurationsHours.push((end - start) / 3600000);
    }
  }
  if (recoveryDurationsHours.length === 0) {
    for (const item of returnedItems) {
      const start = Date.parse(item.created_at);
      const end = Date.parse(item.updated_at ?? item.created_at);
      if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
        recoveryDurationsHours.push((end - start) / 3600000);
      }
    }
  }
  const avgRecoveryHours =
    recoveryDurationsHours.length > 0
      ? Math.round(
          (recoveryDurationsHours.reduce((acc, v) => acc + v, 0) / recoveryDurationsHours.length) *
            10,
        ) / 10
      : null;

  // Top categories
  const catCounts = new Map();
  for (const item of items) {
    const c = item.category || 'Other';
    catCounts.set(c, (catCounts.get(c) ?? 0) + 1);
  }
  const topCategories = [...catCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([category, count]) => ({
      category,
      count,
      pct: totalReports > 0 ? Math.round((count / totalReports) * 100) : 0,
    }));

  // Top locations
  const locCounts = new Map();
  for (const item of items) {
    const loc = (item.location_text || 'Unknown').trim();
    locCounts.set(loc, (locCounts.get(loc) ?? 0) + 1);
  }
  const topLocations = [...locCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([location, count]) => ({
      location,
      count,
      pct: totalReports > 0 ? Math.round((count / totalReports) * 100) : 0,
    }));

  return {
    totalReports,
    lostCount,
    foundCount,
    returnedCount,
    totalMatches: matches.length,
    returnRate,
    avgRecoveryHours,
    topCategories,
    topLocations,
  };
}

export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.user || !auth.admin) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const [
      { data: items },
      { data: matches },
      { data: verifications },
      { data: handovers },
      { data: agentRuns },
    ] = await Promise.all([
      auth.admin
        .from('items')
        .select('id, report_code, type, status, category, title, location_text, event_time, created_at, updated_at')
        .order('created_at', { ascending: false }),
      auth.admin
        .from('matches')
        .select(
          '*, lost_item:items!matches_lost_item_id_fkey(title, report_code), found_item:items!matches_found_item_id_fkey(title, report_code)',
        )
        .order('created_at', { ascending: false }),
      auth.admin.from('verifications').select('id, match_id, attempts, locked, status'),
      auth.admin.from('handovers').select('id, status, created_at, updated_at'),
      auth.admin
        .from('agent_runs')
        .select('id, agent_name, status, duration_ms, created_at')
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const safeItems = items ?? [];
    const safeMatches = matches ?? [];
    const stats = buildAnalytics(safeItems, safeMatches, handovers ?? []);

    return NextResponse.json({
      items: safeItems,
      matches: safeMatches,
      verifications: verifications ?? [],
      agentRuns: agentRuns ?? [],
      stats,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Admin load failed' },
      { status: 500 },
    );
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
    } else if (status === 'returned' || status === 'closed') {
      await auth.admin
        .from('items')
        .update({ status })
        .in('id', [match.lost_item_id, match.found_item_id]);
    }

    return NextResponse.json({ ok: true, match });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Override failed' },
      { status: 500 },
    );
  }
}
