import crypto from 'crypto';
import { getServerEnv } from '@/lib/env';

/**
 * Generates an unforgeable one-time QR handover code bound to a specific handover and match.
 */
export function createOneTimeHandoverCode(handoverId, matchId) {
  if (typeof window !== 'undefined') {
    throw new Error('QR handover secrets can only be generated server-side.');
  }
  const { supabaseServiceRoleKey } = getServerEnv();
  const secret = supabaseServiceRoleKey || process.env.GEMINI_API_KEY || 'findit-local-dev-secret';
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`handover-qr:${handoverId}:${matchId}`)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
  return `FINDIT-QR-${digest}`;
}

/**
 * Validates a scanned or entered one-time QR code using constant-time comparison.
 */
export function verifyOneTimeHandoverCode(handoverId, matchId, candidateCode) {
  if (!candidateCode || typeof candidateCode !== 'string') return false;
  let normalized = candidateCode.trim().toUpperCase();
  // Support scanning either raw `FINDIT-QR-...` or a URL containing `?qr=FINDIT-QR-...`
  if (normalized.includes('QR=')) {
    const match = normalized.match(/QR=(FINDIT-QR-[A-F0-9]{12})/);
    if (match) normalized = match[1];
  }
  const expected = createOneTimeHandoverCode(handoverId, matchId);
  const a = Buffer.from(normalized, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
