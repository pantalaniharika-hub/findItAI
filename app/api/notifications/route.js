import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET() {
    try {
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user)
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { data, error } = await supabase
            .from('notifications')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false });
        if (error)
            return NextResponse.json({ error: error.message }, { status: 500 });
        return NextResponse.json({ notifications: data ?? [] });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load notifications' }, { status: 500 });
    }
}

export async function PATCH(request) {
    try {
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user)
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id } = (await request.json());
        if (!id)
            return NextResponse.json({ error: 'Notification id is required' }, { status: 400 });
        const { error } = await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('id', id)
            .eq('user_id', user.id);
        if (error)
            return NextResponse.json({ error: error.message }, { status: 500 });
        return NextResponse.json({ ok: true });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to mark notification read' }, { status: 500 });
    }
}
