import { AI_CONFIG } from '@/lib/config/constants';
import { callGeminiStructured } from '@/lib/gemini/client';
import { sendEmailViaResend } from '@/lib/email/resend';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { getServerEnv } from '@/lib/env';
import { executeAgentRun, NotificationCopyOutputSchema } from '@/lib/agents/types';

export const NOTIFICATION_SYSTEM_PROMPT = `You are the Notification Agent for FindIt AI.
Write clear, friendly, privacy-safe notification copy and email HTML for a lost-and-found event.
CRITICAL PRIVACY RULE: Never include private details, secret verification answers, or personal contact info before handover.
Return STRICT JSON: { "title", "message", "email_subject", "email_body_html" }.`;

export interface NotificationAgentInput {
  recipientUserId: string;
  recipientEmail?: string | null;
  eventType:
    'match_found' | 'verification_passed' | 'verification_failed' | 'handover_update' | 'system';
  itemTitle: string;
  itemId?: string | null;
  matchId?: string | null;
  actionPath: string;
  contextNote: string;
}

/**
 * Notification Agent: generates privacy-safe alert copy, inserts an in-app Supabase Realtime
 * notification, and optionally sends a Resend email if `RESEND_API_KEY` is configured.
 */
export async function runNotificationAgent(params: NotificationAgentInput) {
  const admin = createAdminSupabaseClient();
  const { appUrl } = getServerEnv();
  const fullActionUrl = `${appUrl}${params.actionPath}`;

  return executeAgentRun({
    agentName: 'Notification Agent',
    itemId: params.itemId ?? null,
    matchId: params.matchId ?? null,
    inputSummary: {
      eventType: params.eventType,
      recipientUserId: params.recipientUserId,
    },
    retries: 1,
    task: async () => {
      const copy = await callGeminiStructured({
        systemPrompt: NOTIFICATION_SYSTEM_PROMPT,
        userPrompt: JSON.stringify({
          event_type: params.eventType,
          item_title: params.itemTitle,
          context: params.contextNote,
          action_url: fullActionUrl,
        }),
        schema: NotificationCopyOutputSchema,
        temperature: 0.3,
        maxOutputTokens: AI_CONFIG.compactMaxOutputTokens,
      });

      let targetEmail = params.recipientEmail ?? null;
      if (!targetEmail) {
        const { data: prof } = await admin
          .from('profiles')
          .select('email')
          .eq('id', params.recipientUserId)
          .maybeSingle();
        targetEmail = (prof?.email as string | undefined) ?? null;
      }

      const emailResult = targetEmail
        ? await sendEmailViaResend({
            to: targetEmail,
            subject: copy.email_subject,
            html: copy.email_body_html,
          })
        : { sent: false, reason: 'Recipient email unavailable' };

      const { data: notification, error } = await admin
        .from('notifications')
        .insert({
          user_id: params.recipientUserId,
          type: params.eventType,
          title: copy.title,
          message: copy.message,
          link: params.actionPath,
          email_sent: emailResult.sent,
        })
        .select('id')
        .single();

      if (error) {
        throw new Error(`Failed to persist notification: ${error.message}`);
      }

      return {
        notificationId: notification.id as string,
        emailSent: emailResult.sent,
        emailReason: emailResult.reason ?? null,
      };
    },
  });
}
