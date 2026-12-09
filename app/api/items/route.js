import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ITEM_CATEGORIES } from '@/lib/env';
import { generateReportCode, sanitizeText } from '@/lib/sanitize';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { ensureUserProfile } from '@/lib/supabase/profile';
import { runReportIngestionPipeline } from '@/lib/agents/pipeline';
const optionalUrl = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().url().optional().nullable());
const CreateItemSchema = z.object({
    type: z.enum(['lost', 'found']),
    title: z.string().min(2).max(140),
    description: z.string().min(8).max(2000),
    category: z.enum(ITEM_CATEGORIES),
    location_text: z.string().min(2).max(240),
    kept_location: z.string().max(240).optional().nullable(),
    lat: z.number().min(-90).max(90).optional().nullable(),
    lng: z.number().min(-180).max(180).optional().nullable(),
    event_time: z.string().min(4),
    image_url: optionalUrl,
    image_path: z.string().max(300).optional().nullable(),
    private_details: z.string().max(1500).optional().nullable(),
});

export async function GET(request) {
    try {
        const supabase = await createServerSupabaseClient();
        const { data: { user }, error: authErr, } = await supabase.auth.getUser();
        if (authErr || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const { searchParams } = new URL(request.url);
        const mine = searchParams.get('mine') === 'true';
        const typeFilter = searchParams.get('type');
        let query = supabase
            .from('items')
            .select('id, report_code, type, status, category, title, description, image_url, location_text, kept_location, lat, lng, event_time, vision_json, keywords, distinguishing_features, canonical_description, owner_id, created_at, updated_at')
            .order('created_at', { ascending: false });
        if (mine)
            query = query.eq('owner_id', user.id);
        if (typeFilter === 'lost' || typeFilter === 'found')
            query = query.eq('type', typeFilter);
        const { data, error } = await query;
        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }
        return NextResponse.json({ items: data ?? [] });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to fetch items' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const supabase = await createServerSupabaseClient();
        const { data: { user }, error: authErr, } = await supabase.auth.getUser();
        if (authErr || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const body = await request.json();
        const parsed = CreateItemSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: 'Invalid input payload', issues: parsed.error.flatten() }, { status: 400 });
        }
        const input = parsed.data;
        if (input.type === 'found' && !input.image_url) {
            return NextResponse.json({ error: 'Photo upload is required for Found Item reports.' }, { status: 400 });
        }
        if (input.type === 'lost' && (!input.private_details || input.private_details.trim().length < 5)) {
            return NextResponse.json({ error: 'Private ownership details (at least 5 characters) are required for Lost Item reports.' }, { status: 400 });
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
            .select('*')
            .single();
        if (insertErr || !created) {
            return NextResponse.json({ error: insertErr?.message ?? 'Failed to insert report.' }, { status: 500 });
        }
        if (input.type === 'lost' && input.private_details) {
            const { error: privErr } = await admin.from('item_private_details').insert({
                item_id: created.id,
                owner_id: user.id,
                details: sanitizeText(input.private_details, 1500),
            });
            if (privErr) {
                await admin.from('items').delete().eq('id', created.id);
                return NextResponse.json({ error: `Failed to isolate private details: ${privErr.message}` }, { status: 500 });
            }
        }
        let pipelineSummary = null;
        let pipelineError = null;
        try {
            pipelineSummary = await runReportIngestionPipeline(created.id);
        }
        catch (err) {
            pipelineError = err instanceof Error ? err.message : 'Agent pipeline failed';
        }
        return NextResponse.json({
            item: created,
            pipeline: pipelineSummary,
            pipelineError,
        }, { status: 201 });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Server error' }, { status: 500 });
    }
}
