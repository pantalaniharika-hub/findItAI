import { NextResponse } from 'next/server';
import { apiError, AppError } from '@/lib/api/response';
import { requireAuthenticatedUser } from '@/lib/supabase/profile';

/**
 * Loads an item's public details, its live agent_runs timeline, and owner-only private details
 * ONLY when the caller owns the lost report.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const { supabase, user } = await requireAuthenticatedUser();

    const { data: item, error } = await supabase
      .from('items')
      .select(
        'id, report_code, type, status, category, title, description, image_url, location_text, kept_location, lat, lng, event_time, vision_json, keywords, distinguishing_features, canonical_description, owner_id, created_at, updated_at',
      )
      .eq('id', id)
      .maybeSingle();

    if (error || !item) {
      throw new AppError('Report not found', 404, 'ITEM_NOT_FOUND');
    }

    const isOwner = item.owner_id === user.id;

    // Fetch agent_runs and (if owner of a lost report) private details in parallel
    const [{ data: runs }, privRes] = await Promise.all([
      supabase
        .from('agent_runs')
        .select(
          'id, agent_name, input_summary, output, status, error_message, duration_ms, created_at',
        )
        .eq('item_id', id)
        .order('created_at', { ascending: true }),
      isOwner && item.type === 'lost'
        ? supabase.from('item_private_details').select('details').eq('item_id', id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    return NextResponse.json({
      item,
      agentRuns: runs ?? [],
      ownPrivateDetails: (privRes.data as { details?: string } | null)?.details ?? null,
      isOwner,
    });
  } catch (err) {
    return apiError(err, 'Failed to load item');
  }
}

/** Deletes a report if the caller owns it (or is staff admin per RLS). */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const { supabase } = await requireAuthenticatedUser();
    const { error } = await supabase.from('items').delete().eq('id', id);
    if (error) {
      throw new AppError(error.message, 403, 'DELETE_FORBIDDEN');
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, 'Delete failed');
  }
}
