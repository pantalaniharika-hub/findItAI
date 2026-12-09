import { Resend } from 'resend';
import { getServerEnv } from '@/lib/env';

export interface EmailSendResult {
  sent: boolean;
  id?: string;
  reason?: string;
}

/**
 * Sends a transactional alert email via Resend when `RESEND_API_KEY` is configured,
 * returning `{ sent: false }` safely otherwise.
 */
export async function sendEmailViaResend(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailSendResult> {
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
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : 'Resend request failed.',
    };
  }
}
