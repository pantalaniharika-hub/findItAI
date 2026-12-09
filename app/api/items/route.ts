import { NextResponse } from 'next/server';
import { PAGINATION_CONFIG } from '@/lib/config/constants';
import { apiError, AppError, parsePagination } from '@/lib/api/response';
import { CreateItemSchema } from '@/lib/validation/schemas';
import { generateReportCode, sanitizeText } from '@/lib/sanitize';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { ensureUserProfile, requireAuthenticatedUser } from '@/lib/supabase/profile';
import { runReportIngestionPipeline } from '@/lib/agents/pipeline';

const ITEM_PUBLIC_COLUMNS =
  'id, report_code, type, status, category, title, description, image_url, location_text, kept_location, lat, lng, event_time, vision_json, keywords, distinguishing_features, canonical_description, owner_id, created_at, updated_at';

/**
 * Lists Lost/Found reports with optional `mine`, `type`, and bounded pagination (`limit`, `offset`).
 * Never selects or exposes `item_private_details`.
 */
export async function GET(request: Request) {
  try {
    const { supabase, user } = await requireAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const mine = searchParams.get('mine') === 'true';
    const typeFilter = searchParams.get('type');
    const { limit, offset } = parsePagination(
      searchParams,
      PAGINATION_CONFIG.defaultLimit,
      PAGINATION_CONFIG.maxLimit,
    );

    let query = supabase
      .from('items')
      .select(ITEM_PUBLIC_COLUMNS)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (mine) query = query.eq('owner_id', user.id);
    if (typeFilter === 'lost' || typeFilter === 'found') query = query.eq('type', typeFilter);

    const { data, error } = await query;
    if (error) {
      throw new AppError(error.message, 500, 'ITEMS_FETCH_FAILED');
    }
    return NextResponse.json({ items: data ?? [], pagination: { limit, offset } });
  } catch (err) {
    return apiError(err, 'Failed to fetch items');
  }
}

/**
 * Creates a Lost or Found report, isolates owner-only `item_private_details`,
 * and runs the automated 6-agent ingestion & Smart Watching pipeline.
 */
export async function POST(request: Request) {
  try {
    const { user } = await requireAuthenticatedUser();
    const body: unknown = await request.json();
    const parsed = CreateItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input payload', issues: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const input = parsed.data;
    if (input.type === 'found' && !input.image_url) {
      throw new AppError('Photo upload is required for Found Item reports.', 400, 'IMAGE_REQUIRED');
    }
    if (
      input.type === 'lost' &&
      (!input.private_details || input.private_details.trim().length < 5)
    ) {
      throw new AppError(
        'Private ownership details (at least 5 characters) are required for Lost Item reports.',
        400,
        'PRIVATE_DETAILS_REQUIRED',
      );
    }

    await ensureUserProfile(user);
    const admin = createAdminSupabaseClient();
    const reportCode = generateReportCode(input.type);

    const { data: created, error: insertErr } = await admin
      .from('items')
      .insert({
        report_code: reportCode,
        type: input.type,
        title: sanitizeText(input.title, 140),
        description: sanitizeText(input.description, 2000),
        category: input.category,
        location_text: sanitizeText(input.location_text, 240),
        kept_location: input.kept_location ? sanitizeText(input.kept_location, 240) : null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        event_time: new Date(input.event_time).toISOString(),
        image_url: input.image_url ?? null,
        image_path: input.image_path ?? null,
        owner_id: user.id,
      })
      .select(ITEM_PUBLIC_COLUMNS)
      .single();

    if (insertErr || !created) {
      throw new AppError(
        insertErr?.message ?? 'Failed to insert report.',
        500,
        'ITEM_INSERT_FAILED',
      );
    }

    if (input.type === 'lost' && input.private_details) {
      const { error: privErr } = await admin.from('item_private_details').insert({
        item_id: created.id,
        owner_id: user.id,
        details: sanitizeText(input.private_details, 1500),
      });
      if (privErr) {
        await admin.from('items').delete().eq('id', created.id);
        throw new AppError(
          `Failed to isolate private details: ${privErr.message}`,
          500,
          'PRIVATE_ISOLATION_FAILED',
        );
      }
    }

    let pipelineSummary = null;
    let pipelineError: string | null = null;
    try {
      pipelineSummary = await runReportIngestionPipeline(created.id as string);
    } catch (err) {
      pipelineError = err instanceof Error ? err.message : 'Agent pipeline failed';
    }

    return NextResponse.json({
      item: created,
      pipeline: pipelineSummary,
      pipelineError,
    });
  } catch (err) {
    return apiError(err, 'Failed to create report');
  }
}
