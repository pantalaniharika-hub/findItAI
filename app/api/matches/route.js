import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET() {
    try {
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const { data, error } = await supabase
            .from('matches')
            .select(`
        *,
        lost_item:items!matches_lost_item_id_fkey(id, report_code, title, category, description, image_url, location_text, event_time, vision_json, distinguishing_features, owner_id, status),
        found_item:items!matches_found_item_id_fkey(id, report_code, title, category, description, image_url, location_text, kept_location, event_time, vision_json, distinguishing_features, owner_id, status)
      `)
            .order('score', { ascending: false });
        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }
        return NextResponse.json({ matches: data ?? [] });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load matches' }, { status: 500 });
    }
}
