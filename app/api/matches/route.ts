import { NextResponse } from 'next/server';
import { PAGINATION_CONFIG } from '@/lib/config/constants';
import { apiError, AppError, parsePagination } from '@/lib/api/response';
import { requireAuthenticatedUser } from '@/lib/supabase/profile';

/**
 * Lists ranked matches visible to the authenticated participant (enforced via Supabase RLS),
 * with bounded pagination and zero exposure of `item_private_details`.
 */
export async function GET(request: Request) {
  try {
    const { supabase } = await requireAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const { limit, offset } = parsePagination(
      searchParams,
      PAGINATION_CONFIG.defaultLimit,
      PAGINATION_CONFIG.maxLimit,
    );

    const { data, error } = await supabase
      .from('matches')
      .select(
        `
        id, lost_item_id, found_item_id, score, breakdown_json, explanation, mismatches, status, created_at,
        lost_item:items!matches_lost_item_id_fkey(id, report_code, title, category, description, image_url, location_text, event_time, vision_json, distinguishing_features, owner_id, status),
        found_item:items!matches_found_item_id_fkey(id, report_code, title, category, description, image_url, location_text, kept_location, event_time, vision_json, distinguishing_features, owner_id, status)
      `,
      )
      .order('score', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      throw new AppError(error.message, 500, 'MATCHES_FETCH_FAILED');
    }
    return NextResponse.json({ matches: data ?? [], pagination: { limit, offset } });
  } catch (err) {
    return apiError(err, 'Failed to load matches');
  }
}
