import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { runReportIngestionPipeline } from '@/lib/agents/pipeline';

export async function POST(_request, context) {
    try {
        const { id } = await context.params;
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const { data: item } = await supabase
            .from('items')
            .select('id, owner_id')
            .eq('id', id)
            .maybeSingle();
        if (!item) {
            return NextResponse.json({ error: 'Report not found' }, { status: 404 });
        }
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single();
        if (item.owner_id !== user.id && profile?.role !== 'admin') {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        const result = await runReportIngestionPipeline(id);
        return NextResponse.json({ ok: true, result });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Pipeline execution failed' }, { status: 500 });
    }
}
