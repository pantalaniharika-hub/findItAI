import { NextResponse } from 'next/server';
import { apiError, AppError } from '@/lib/api/response';
import { AdminOverrideSchema } from '@/lib/validation/schemas';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { isUserAdmin, requireAuthenticatedUser } from '@/lib/supabase/profile';

interface AdminItemRow {
  id: string;
  type: 'lost' | 'found';
  status: string;
  category: string;
  location_text: string;
  created_at: string;
  updated_at?: string;
}

interface AdminHandoverRow {
  status: string;
  created_at: string;
  updated_at: string;
}

function buildAnalytics(
  items: AdminItemRow[],
  matchesCount: number,
  handovers: AdminHandoverRow[],
) {
  const totalReports = items.length;
  const lostCount = items.filter((i) => i.type === 'lost').length;
  const foundCount = items.filter((i) => i.type === 'found').length;
  const returnedItems = items.filter((i) => i.status === 'returned' || i.status === 'closed');
  const returnedCount = returnedItems.length;
  const returnRate = totalReports > 0 ? Math.round((returnedCount / totalReports) * 100) : 0;

  const recoveryDurationsHours: number[] = [];
  for (const h of handovers.filter((row) => row.status === 'returned' || row.status === 'closed')) {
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

  const catCounts = new Map<string, number>();
  const locCounts = new Map<string, number>();
  for (const item of items) {
    const cat = item.category || 'Other';
    catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
    const loc = (item.location_text || 'Unknown').trim();
    locCounts.set(loc, (locCounts.get(loc) ?? 0) + 1);
  }

  const topCategories = [...catCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([category, count]) => ({
      category,
      count,
      pct: totalReports > 0 ? Math.round((count / totalReports) * 100) : 0,
    }));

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
    totalMatches: matchesCount,
    returnRate,
    avgRecoveryHours,
    topCategories,
    topLocations,
  };
}

/**
 * Staff Admin endpoint returning live analytics (return rate, average recovery hours,
 * top categories & locations) plus match/report overview.
 */
export async function GET() {
  try {
    const { user } = await requireAuthenticatedUser();
    if (!(await isUserAdmin(user.id))) {
      throw new AppError('Forbidden — staff admin role required', 403, 'ADMIN_REQUIRED');
    }

    const admin = createAdminSupabaseClient();
    const [
      { data: items },
      { data: matches },
      { data: verifications },
      { data: handovers },
      { data: agentRuns },
    ] = await Promise.all([
      admin
        .from('items')
        .select(
          'id, report_code, type, status, category, title, location_text, event_time, created_at, updated_at',
        )
        .order('created_at', { ascending: false })
        .limit(200),
      admin
        .from('matches')
        .select(
          'id, score, status, created_at, lost_item:items!matches_lost_item_id_fkey(title, report_code), found_item:items!matches_found_item_id_fkey(title, report_code)',
        )
        .order('created_at', { ascending: false })
        .limit(100),
      admin.from('verifications').select('id, match_id, attempts, locked, status').limit(100),
      admin.from('handovers').select('id, status, created_at, updated_at').limit(100),
      admin
        .from('agent_runs')
        .select('id, agent_name, status, duration_ms, created_at')
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const safeItems = (items ?? []) as AdminItemRow[];
    const safeMatches = matches ?? [];
    const stats = buildAnalytics(
      safeItems,
      safeMatches.length,
      (handovers ?? []) as AdminHandoverRow[],
    );

    return NextResponse.json({
      items: safeItems,
      matches: safeMatches,
      verifications: verifications ?? [],
      agentRuns: agentRuns ?? [],
      stats,
    });
  } catch (err) {
    return apiError(err, 'Admin load failed');
  }
}

/** Allows staff admin to manually override a disputed match status. */
export async function POST(request: Request) {
  try {
    const { user } = await requireAuthenticatedUser();
    if (!(await isUserAdmin(user.id))) {
      throw new AppError('Forbidden — staff admin role required', 403, 'ADMIN_REQUIRED');
    }

    const body: unknown = await request.json();
    const parsed = AdminOverrideSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError('Invalid override request', 400, 'INVALID_OVERRIDE');
    }

    const { matchId, status } = parsed.data;
    const admin = createAdminSupabaseClient();
    const { data: match, error } = await admin
      .from('matches')
      .update({ status })
      .eq('id', matchId)
      .select('id, lost_item_id, found_item_id, status')
      .single();

    if (error || !match) {
      throw new AppError(error?.message ?? 'Match not found', 404, 'MATCH_NOT_FOUND');
    }

    if (status === 'verified') {
      await Promise.all([
        admin
          .from('verifications')
          .update({ status: 'passed', locked: false })
          .eq('match_id', matchId),
        admin
          .from('items')
          .update({ status: 'verified' })
          .in('id', [match.lost_item_id, match.found_item_id]),
      ]);
    } else if (status === 'returned' || status === 'closed') {
      await admin
        .from('items')
        .update({ status })
        .in('id', [match.lost_item_id, match.found_item_id]);
    }

    return NextResponse.json({ ok: true, match });
  } catch (err) {
    return apiError(err, 'Override failed');
  }
}
