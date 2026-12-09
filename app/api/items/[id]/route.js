import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET(_request, context) {
    try {
        const { id } = await context.params;
        const supabase = await createServerSupabaseClient();
        const { data: { user }, error: authErr, } = await supabase.auth.getUser();
        if (authErr || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const { data: item, error } = await supabase
            .from('items')
            .select('id, report_code, type, status, category, title, description, image_url, location_text, kept_location, lat, lng, event_time, vision_json, keywords, distinguishing_features, canonical_description, owner_id, created_at, updated_at')
            .eq('id', id)
            .maybeSingle();
        if (error || !item) {
            return NextResponse.json({ error: 'Report not found' }, { status: 404 });
        }
        const { data: runs } = await supabase
            .from('agent_runs')
            .select('*')
            .eq('item_id', id)
            .order('created_at', { ascending: true });
        let ownPrivateDetails = null;
        if (item.owner_id === user.id && item.type === 'lost') {
            const { data: priv } = await supabase
                .from('item_private_details')
                .select('details')
                .eq('item_id', id)
                .maybeSingle();
            ownPrivateDetails = priv?.details ?? null;
        }
        return NextResponse.json({
            item,
            agentRuns: runs ?? [],
            ownPrivateDetails,
            isOwner: item.owner_id === user.id,
        });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load item' }, { status: 500 });
    }
}

export async function DELETE(_request, context) {
    try {
        const { id } = await context.params;
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user)
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { error } = await supabase.from('items').delete().eq('id', id);
        if (error)
            return NextResponse.json({ error: error.message }, { status: 403 });
        return NextResponse.json({ ok: true });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Delete failed' }, { status: 500 });
    }
}
