import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { sanitizeText } from '@/lib/sanitize';
import { runNotificationAgent } from '@/lib/agents/notificationAgent';
const UpdateHandoverSchema = z.object({
    action: z.enum(['schedule', 'chat', 'confirm']),
    method: z.enum(['pickup', 'chat']).optional(),
    location: z.string().min(2).max(240).optional(),
    scheduled_at: z.string().optional(),
    message: z.string().min(1).max(600).optional(),
});

export async function GET(_request, context) {
    try {
        const { matchId } = await context.params;
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user)
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const admin = createAdminSupabaseClient();
        const { data: match } = await admin
            .from('matches')
            .select(`
        *,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id, report_code),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id, report_code, kept_location, location_text)
      `)
            .eq('id', matchId)
            .single();
        if (!match)
            return NextResponse.json({ error: 'Match not found' }, { status: 404 });
        const lostItem = Array.isArray(match.lost_item) ? match.lost_item[0] : match.lost_item;
        const foundItem = Array.isArray(match.found_item) ? match.found_item[0] : match.found_item;
        const isParticipant = lostItem?.owner_id === user.id || foundItem?.owner_id === user.id;
        const { data: prof } = await admin.from('profiles').select('role').eq('id', user.id).single();
        if (!isParticipant && prof?.role !== 'admin') {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        const allowedStatuses = ['verified', 'handover_scheduled', 'returned', 'closed'];
        if (!allowedStatuses.includes(match.status)) {
            return NextResponse.json({ error: 'Handover & contact sharing are locked until ownership verification passes.' }, { status: 403 });
        }
        const { data: handover } = await admin
            .from('handovers')
            .select('*')
            .eq('match_id', matchId)
            .maybeSingle();
        const [{ data: ownerProf }, { data: finderProf }] = await Promise.all([
            admin.from('profiles').select('full_name, email').eq('id', lostItem.owner_id).single(),
            admin.from('profiles').select('full_name, email').eq('id', foundItem.owner_id).single(),
        ]);
        return NextResponse.json({
            match,
            handover,
            roleSide: lostItem.owner_id === user.id ? 'lost' : 'found',
            contacts: {
                owner: ownerProf,
                finder: finderProf,
            },
        });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load handover' }, { status: 500 });
    }
}

export async function PATCH(request, context) {
    try {
        const { matchId } = await context.params;
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user)
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const body = await request.json();
        const parsed = UpdateHandoverSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: 'Invalid handover update payload' }, { status: 400 });
        }
        const admin = createAdminSupabaseClient();
        const { data: match } = await admin
            .from('matches')
            .select(`
        *,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id)
      `)
            .eq('id', matchId)
            .single();
        if (!match)
            return NextResponse.json({ error: 'Match not found' }, { status: 404 });
        const lostItem = Array.isArray(match.lost_item) ? match.lost_item[0] : match.lost_item;
        const foundItem = Array.isArray(match.found_item) ? match.found_item[0] : match.found_item;
        const isLostOwner = lostItem.owner_id === user.id;
        const isFoundOwner = foundItem.owner_id === user.id;
        if (!isLostOwner && !isFoundOwner) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        const { data: handover } = await admin
            .from('handovers')
            .select('*')
            .eq('match_id', matchId)
            .single();
        if (!handover) {
            return NextResponse.json({ error: 'Handover proposal not found' }, { status: 404 });
        }
        const input = parsed.data;
        const otherUserId = isLostOwner ? foundItem.owner_id : lostItem.owner_id;
        if (input.action === 'schedule') {
            let parsedScheduledAt = handover.scheduled_at;
            if (input.scheduled_at && input.scheduled_at.trim() !== '') {
                const ms = Date.parse(input.scheduled_at);
                if (Number.isNaN(ms)) {
                    return NextResponse.json({ error: 'Invalid handover date/time format.' }, { status: 400 });
                }
                parsedScheduledAt = new Date(ms).toISOString();
            }
            const { data: updated, error } = await admin
                .from('handovers')
                .update({
                method: input.method ?? handover.method,
                location: input.location ? sanitizeText(input.location, 240) : handover.location,
                scheduled_at: parsedScheduledAt,
                status: 'scheduled',
            })
                .eq('id', handover.id)
                .select('*')
                .single();
            if (error)
                return NextResponse.json({ error: error.message }, { status: 500 });
            await admin.from('matches').update({ status: 'handover_scheduled' }).eq('id', matchId);
            await admin
                .from('items')
                .update({ status: 'handover_scheduled' })
                .in('id', [lostItem.id, foundItem.id]);
            await runNotificationAgent({
                recipientUserId: otherUserId,
                eventType: 'handover_update',
                itemTitle: lostItem.title,
                itemId: lostItem.id,
                matchId,
                actionPath: `/handovers/${matchId}`,
                contextNote: `Handover scheduled at ${updated.location}.`,
            }).catch(() => undefined);
            return NextResponse.json({ handover: updated });
        }
        if (input.action === 'chat' && input.message) {
            const messages = Array.isArray(handover.chat_messages) ? [...handover.chat_messages] : [];
            messages.push({
                id: crypto.randomUUID(),
                senderRole: isLostOwner ? 'owner' : 'finder',
                text: sanitizeText(input.message, 600),
                sentAt: new Date().toISOString(),
            });
            const { data: updated, error } = await admin
                .from('handovers')
                .update({ chat_messages: messages })
                .eq('id', handover.id)
                .select('*')
                .single();
            if (error)
                return NextResponse.json({ error: error.message }, { status: 500 });
            return NextResponse.json({ handover: updated });
        }
        // Confirm handover from current user's side
        const lostConfirmed = isLostOwner ? true : handover.lost_side_confirmed;
        const foundConfirmed = isFoundOwner ? true : handover.found_side_confirmed;
        const bothConfirmed = lostConfirmed && foundConfirmed;
        const { data: updated, error } = await admin
            .from('handovers')
            .update({
            lost_side_confirmed: lostConfirmed,
            found_side_confirmed: foundConfirmed,
            status: bothConfirmed ? 'returned' : handover.status,
        })
            .eq('id', handover.id)
            .select('*')
            .single();
        if (error)
            return NextResponse.json({ error: error.message }, { status: 500 });
        if (bothConfirmed) {
            await admin.from('matches').update({ status: 'returned' }).eq('id', matchId);
            await admin
                .from('items')
                .update({ status: 'returned' })
                .in('id', [lostItem.id, foundItem.id]);
            await runNotificationAgent({
                recipientUserId: otherUserId,
                eventType: 'handover_update',
                itemTitle: lostItem.title,
                itemId: lostItem.id,
                matchId,
                actionPath: `/handovers/${matchId}`,
                contextNote: 'Both sides confirmed! Item status is now Returned.',
            }).catch(() => undefined);
        }
        return NextResponse.json({ handover: updated });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Handover update failed' }, { status: 500 });
    }
}
