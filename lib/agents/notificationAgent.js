import { callGeminiStructured } from '@/lib/gemini/client';
import { sendEmailViaResend } from '@/lib/email/resend';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { getServerEnv } from '@/lib/env';
import { executeAgentRun, NotificationCopyOutputSchema, } from '@/lib/agents/types';

export const NOTIFICATION_SYSTEM_PROMPT = `You are the Notification Agent for FindIt AI.
Write clear, friendly, privacy-safe notification copy and email HTML for a lost-and-found event.
CRITICAL PRIVACY RULE: Never include private details, secret verification answers, or personal contact info before handover.
Return STRICT JSON: { "title", "message", "email_subject", "email_body_html" }.`;

export async function runNotificationAgent(params) {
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
            });
            let targetEmail = params.recipientEmail ?? null;
            if (!targetEmail) {
                const { data: prof } = await admin
                    .from('profiles')
                    .select('email')
                    .eq('id', params.recipientUserId)
                    .maybeSingle();
                targetEmail = prof?.email ?? null;
            }
            let emailResult = {
                sent: false,
                reason: 'Recipient email unavailable',
            };
            if (targetEmail) {
                emailResult = await sendEmailViaResend({
                    to: targetEmail,
                    subject: copy.email_subject,
                    html: copy.email_body_html,
                });
            }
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
                .select('*')
                .single();
            if (error) {
                throw new Error(`Failed to persist notification: ${error.message}`);
            }
            return {
                notificationId: notification.id,
                emailSent: emailResult.sent,
                emailReason: emailResult.reason ?? null,
            };
        },
    });
}
