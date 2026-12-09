import { NextResponse } from 'next/server';
import { PAGINATION_CONFIG } from '@/lib/config/constants';
import { apiError, AppError, parsePagination } from '@/lib/api/response';
import { MarkNotificationReadSchema } from '@/lib/validation/schemas';
import { requireAuthenticatedUser } from '@/lib/supabase/profile';

/** Lists paginated in-app notifications belonging strictly to the current user. */
export async function GET(request: Request) {
  try {
    const { supabase, user } = await requireAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const { limit, offset } = parsePagination(
      searchParams,
      PAGINATION_CONFIG.defaultLimit,
      PAGINATION_CONFIG.maxLimit,
    );

    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, title, message, link, email_sent, is_read, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      throw new AppError(error.message, 500, 'NOTIFICATIONS_FETCH_FAILED');
    }
    return NextResponse.json({ notifications: data ?? [], pagination: { limit, offset } });
  } catch (err) {
    return apiError(err, 'Failed to load notifications');
  }
}

/** Marks a specific notification (or all unread notifications) as read for the caller. */
export async function PATCH(request: Request) {
  try {
    const { supabase, user } = await requireAuthenticatedUser();
    const body: unknown = await request.json();
    const parsed = MarkNotificationReadSchema.safeParse(body);
    if (!parsed.success || (!parsed.data.id && !parsed.data.all)) {
      throw new AppError('Notification id or all=true is required', 400, 'INVALID_INPUT');
    }

    let query = supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id);

    if (parsed.data.id) {
      query = query.eq('id', parsed.data.id);
    } else {
      query = query.eq('is_read', false);
    }

    const { error } = await query;
    if (error) {
      throw new AppError(error.message, 500, 'NOTIFICATION_UPDATE_FAILED');
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, 'Failed to mark notification read');
  }
}
