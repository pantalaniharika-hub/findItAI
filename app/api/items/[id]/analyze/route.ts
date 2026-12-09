import { NextResponse } from 'next/server';
import { apiError, AppError } from '@/lib/api/response';
import { isUserAdmin, requireAuthenticatedUser } from '@/lib/supabase/profile';
import { runReportIngestionPipeline } from '@/lib/agents/pipeline';

/**
 * Re-runs the 6-agent ingestion pipeline for an owner or staff admin,
 * reusing cached Vision/Analysis unless `?force=true` is passed.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const { supabase, user } = await requireAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const forceReanalyze = searchParams.get('force') === 'true';

    const { data: item } = await supabase
      .from('items')
      .select('id, owner_id')
      .eq('id', id)
      .maybeSingle();

    if (!item) {
      throw new AppError('Report not found', 404, 'ITEM_NOT_FOUND');
    }

    const adminFlag = item.owner_id === user.id ? false : await isUserAdmin(user.id);
    if (item.owner_id !== user.id && !adminFlag) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }

    const result = await runReportIngestionPipeline(id, { forceReanalyze });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return apiError(err, 'Pipeline execution failed');
  }
}
