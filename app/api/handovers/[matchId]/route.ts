import { NextResponse } from 'next/server';
import { apiError, AppError } from '@/lib/api/response';
import { UpdateHandoverSchema } from '@/lib/validation/schemas';
import { sanitizeText } from '@/lib/sanitize';
import { createOneTimeHandoverCode, verifyOneTimeHandoverCode } from '@/lib/qr';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { isUserAdmin, requireAuthenticatedUser } from '@/lib/supabase/profile';
import { runNotificationAgent } from '@/lib/agents/notificationAgent';

interface HandoverMatchItem {
  id: string;
  title: string;
  owner_id: string;
  report_code?: string;
  kept_location?: string | null;
  location_text?: string;
}

const HANDOVER_COLUMNS =
  'id, match_id, method, location, scheduled_at, suggested_slots, chat_messages, lost_side_confirmed, found_side_confirmed, contact_shared, status, created_at, updated_at';

/**
 * Loads post-verification handover coordination, unlocked contact profiles,
 * and the owner's one-time QR handover code (hidden from the finder).
 */
export async function GET(_request: Request, context: { params: Promise<{ matchId: string }> }) {
  try {
    const { matchId } = await context.params;
    const { user } = await requireAuthenticatedUser();
    const admin = createAdminSupabaseClient();

    const { data: match } = await admin
      .from('matches')
      .select(
        `
        id, status,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id, report_code),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id, report_code, kept_location, location_text)
      `,
      )
      .eq('id', matchId)
      .single();

    if (!match) throw new AppError('Match not found', 404, 'MATCH_NOT_FOUND');

    const lostItem = (
      Array.isArray(match.lost_item) ? match.lost_item[0] : match.lost_item
    ) as HandoverMatchItem;
    const foundItem = (
      Array.isArray(match.found_item) ? match.found_item[0] : match.found_item
    ) as HandoverMatchItem;

    const isLostOwner = lostItem.owner_id === user.id;
    const isFoundOwner = foundItem.owner_id === user.id;
    const adminFlag = isLostOwner || isFoundOwner ? false : await isUserAdmin(user.id);
    if (!isLostOwner && !isFoundOwner && !adminFlag) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }

    const allowedStatuses = ['verified', 'handover_scheduled', 'returned', 'closed'];
    if (!allowedStatuses.includes(match.status as string)) {
      throw new AppError(
        'Handover & contact sharing are locked until ownership verification passes.',
        403,
        'VERIFICATION_REQUIRED',
      );
    }

    const [{ data: handover }, { data: ownerProf }, { data: finderProf }] = await Promise.all([
      admin.from('handovers').select(HANDOVER_COLUMNS).eq('match_id', matchId).maybeSingle(),
      admin.from('profiles').select('full_name, email').eq('id', lostItem.owner_id).single(),
      admin.from('profiles').select('full_name, email').eq('id', foundItem.owner_id).single(),
    ]);

    const qrCode =
      handover && (isLostOwner || adminFlag) && handover.status !== 'returned'
        ? createOneTimeHandoverCode(handover.id as string, matchId)
        : null;

    return NextResponse.json({
      match,
      handover,
      qrCode,
      qrRedeemed: handover?.status === 'returned',
      roleSide: isLostOwner ? 'lost' : 'found',
      contacts: { owner: ownerProf, finder: finderProf },
    });
  } catch (err) {
    return apiError(err, 'Failed to load handover');
  }
}

/**
 * Updates handover schedule, secure in-app chat, one-time QR code redemption by the
 * item holder (`redeem_qr`), or dual-side manual return confirmation.
 */
export async function PATCH(request: Request, context: { params: Promise<{ matchId: string }> }) {
  try {
    const { matchId } = await context.params;
    const { user } = await requireAuthenticatedUser();
    const body: unknown = await request.json();
    const parsed = UpdateHandoverSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError('Invalid handover update payload', 400, 'INVALID_PAYLOAD');
    }

    const admin = createAdminSupabaseClient();
    const { data: match } = await admin
      .from('matches')
      .select(
        `
        id,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id)
      `,
      )
      .eq('id', matchId)
      .single();

    if (!match) throw new AppError('Match not found', 404, 'MATCH_NOT_FOUND');

    const lostItem = (
      Array.isArray(match.lost_item) ? match.lost_item[0] : match.lost_item
    ) as HandoverMatchItem;
    const foundItem = (
      Array.isArray(match.found_item) ? match.found_item[0] : match.found_item
    ) as HandoverMatchItem;
    const isLostOwner = lostItem.owner_id === user.id;
    const isFoundOwner = foundItem.owner_id === user.id;
    if (!isLostOwner && !isFoundOwner) throw new AppError('Forbidden', 403, 'FORBIDDEN');

    const { data: handover } = await admin
      .from('handovers')
      .select(HANDOVER_COLUMNS)
      .eq('match_id', matchId)
      .single();
    if (!handover) throw new AppError('Handover proposal not found', 404, 'HANDOVER_NOT_FOUND');

    const input = parsed.data;
    const otherUserId = isLostOwner ? foundItem.owner_id : lostItem.owner_id;

    if (input.action === 'schedule') {
      let parsedScheduledAt = handover.scheduled_at as string | null;
      if (input.scheduled_at && input.scheduled_at.trim() !== '') {
        const ms = Date.parse(input.scheduled_at);
        if (Number.isNaN(ms)) {
          throw new AppError('Invalid handover date/time format.', 400, 'INVALID_DATE');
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
        .select(HANDOVER_COLUMNS)
        .single();
      if (error) throw new AppError(error.message, 500, 'SCHEDULE_UPDATE_FAILED');

      await Promise.all([
        admin.from('matches').update({ status: 'handover_scheduled' }).eq('id', matchId),
        admin
          .from('items')
          .update({ status: 'handover_scheduled' })
          .in('id', [lostItem.id, foundItem.id]),
        runNotificationAgent({
          recipientUserId: otherUserId,
          eventType: 'handover_update',
          itemTitle: lostItem.title,
          itemId: lostItem.id,
          matchId,
          actionPath: `/handovers/${matchId}`,
          contextNote: `Handover scheduled at ${updated.location}.`,
        }).catch(() => undefined),
      ]);
      return NextResponse.json({ handover: updated });
    }

    if (input.action === 'chat' && input.message) {
      const prevMessages = Array.isArray(handover.chat_messages) ? handover.chat_messages : [];
      const nextMessages = [
        ...prevMessages,
        {
          id: crypto.randomUUID(),
          senderRole: isLostOwner ? 'owner' : 'finder',
          text: sanitizeText(input.message, 600),
          sentAt: new Date().toISOString(),
        },
      ];
      const { data: updated, error } = await admin
        .from('handovers')
        .update({ chat_messages: nextMessages })
        .eq('id', handover.id)
        .select(HANDOVER_COLUMNS)
        .single();
      if (error) throw new AppError(error.message, 500, 'CHAT_FAILED');
      return NextResponse.json({ handover: updated });
    }

    if (input.action === 'redeem_qr') {
      if (!isFoundOwner) {
        throw new AppError(
          'Only the item holder (finder) can scan and redeem the one-time QR handover code.',
          403,
          'FINDER_ONLY',
        );
      }
      if (handover.status === 'returned') {
        throw new AppError(
          'This one-time QR handover code has already been redeemed.',
          409,
          'QR_REUSED',
        );
      }
      if (!verifyOneTimeHandoverCode(handover.id as string, matchId, input.qrCode ?? '')) {
        throw new AppError(
          'Invalid one-time QR handover code. Ask the owner to show the active code.',
          400,
          'INVALID_QR',
        );
      }

      const { data: updated, error } = await admin
        .from('handovers')
        .update({ lost_side_confirmed: true, found_side_confirmed: true, status: 'returned' })
        .eq('id', handover.id)
        .select(HANDOVER_COLUMNS)
        .single();
      if (error) throw new AppError(error.message, 500, 'QR_REDEEM_FAILED');

      await Promise.all([
        admin.from('matches').update({ status: 'returned' }).eq('id', matchId),
        admin.from('items').update({ status: 'returned' }).in('id', [lostItem.id, foundItem.id]),
        admin.from('agent_runs').insert({
          item_id: lostItem.id,
          match_id: matchId,
          agent_name: 'Recovery Coordinator Agent',
          input_summary: { action: 'redeem_one_time_qr' },
          output: {
            summary: 'One-time QR code scanned by item holder; return confirmed & closed.',
          },
          status: 'completed',
          duration_ms: 1,
        }),
        runNotificationAgent({
          recipientUserId: lostItem.owner_id,
          eventType: 'handover_update',
          itemTitle: lostItem.title,
          itemId: lostItem.id,
          matchId,
          actionPath: `/handovers/${matchId}`,
          contextNote: 'QR handover code verified by item holder! Item marked as Returned.',
        }).catch(() => undefined),
      ]);

      return NextResponse.json({ handover: updated, qrRedeemed: true });
    }

    const lostConfirmed = isLostOwner ? true : Boolean(handover.lost_side_confirmed);
    const foundConfirmed = isFoundOwner ? true : Boolean(handover.found_side_confirmed);
    const bothConfirmed = lostConfirmed && foundConfirmed;

    const { data: updated, error } = await admin
      .from('handovers')
      .update({
        lost_side_confirmed: lostConfirmed,
        found_side_confirmed: foundConfirmed,
        status: bothConfirmed ? 'returned' : handover.status,
      })
      .eq('id', handover.id)
      .select(HANDOVER_COLUMNS)
      .single();
    if (error) throw new AppError(error.message, 500, 'CONFIRM_FAILED');

    if (bothConfirmed) {
      await Promise.all([
        admin.from('matches').update({ status: 'returned' }).eq('id', matchId),
        admin.from('items').update({ status: 'returned' }).in('id', [lostItem.id, foundItem.id]),
        runNotificationAgent({
          recipientUserId: otherUserId,
          eventType: 'handover_update',
          itemTitle: lostItem.title,
          itemId: lostItem.id,
          matchId,
          actionPath: `/handovers/${matchId}`,
          contextNote: 'Both sides confirmed! Item status is now Returned.',
        }).catch(() => undefined),
      ]);
    }

    return NextResponse.json({ handover: updated });
  } catch (err) {
    return apiError(err, 'Handover update failed');
  }
}
