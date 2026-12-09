import { Resend } from 'resend';
import { getServerEnv } from '@/lib/env';

export async function sendEmailViaResend(params) {
    const { resendApiKey, resendFromEmail } = getServerEnv();
    if (!resendApiKey) {
        return {
            sent: false,
            reason: 'RESEND_API_KEY is not configured; email delivery skipped.',
        };
    }
    try {
        const resend = new Resend(resendApiKey);
        const { data, error } = await resend.emails.send({
            from: resendFromEmail,
            to: params.to,
            subject: params.subject,
            html: params.html,
        });
        if (error) {
            return { sent: false, reason: error.message };
        }
        return { sent: true, id: data?.id };
    }
    catch (err) {
        return {
            sent: false,
            reason: err instanceof Error ? err.message : 'Resend request failed.',
        };
    }
}
