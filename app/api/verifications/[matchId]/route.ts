import { NextResponse } from 'next/server';
import { VERIFICATION_CONFIG } from '@/lib/config/constants';
import { apiError, AppError } from '@/lib/api/response';
import { SubmitAnswersSchema } from '@/lib/validation/schemas';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { requireAuthenticatedUser } from '@/lib/supabase/profile';
import {
  generateVerificationQuestions,
  judgeVerificationAnswers,
} from '@/lib/agents/verificationAgent';
import { runNotificationAgent } from '@/lib/agents/notificationAgent';
import { runRecoveryCoordinatorAgent } from '@/lib/agents/recoveryAgent';

interface AuditEntry {
  timestamp: string;
  event: string;
  attempt: number;
  status: string;
  confidence?: number;
  summary: string;
}

interface VerificationLastResult {
  passed?: boolean;
  confidence?: number;
  summary?: string;
  lockUntil?: string | null;
  auditLog?: AuditEntry[];
}

interface VerificationRow {
  id: string;
  match_id: string;
  claimant_id: string;
  questions: Array<{ id: string; prompt: string }>;
  attempts: number;
  max_attempts: number;
  locked: boolean;
  last_result: VerificationLastResult | null;
  status: string;
  created_at?: string;
}

const VERIFICATION_SAFE_COLUMNS =
  'id, match_id, claimant_id, questions, attempts, max_attempts, locked, last_result, status, created_at';

function appendAudit(
  existingLastResult: VerificationLastResult | null | undefined,
  entry: Omit<AuditEntry, 'timestamp'>,
): AuditEntry[] {
  const prevLog = Array.isArray(existingLastResult?.auditLog) ? existingLastResult.auditLog : [];
  return [
    ...prevLog.slice(-(VERIFICATION_CONFIG.maxAuditEntries - 1)),
    {
      timestamp: new Date().toISOString(),
      ...entry,
    },
  ];
}

async function maybeReleaseExpiredLock(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  vr: VerificationRow,
): Promise<VerificationRow> {
  if (!vr.locked) return vr;
  const lockUntilIso = vr.last_result?.lockUntil;
  if (!lockUntilIso) return vr;
  const lockUntilMs = Date.parse(lockUntilIso);
  if (Number.isNaN(lockUntilMs) || Date.now() < lockUntilMs) return vr;

  const nextAudit = appendAudit(vr.last_result, {
    event: 'temporary_lock_expired',
    attempt: vr.attempts,
    status: 'pending',
    summary: `${VERIFICATION_CONFIG.temporaryLockMinutes}-minute temporary lock elapsed; attempts reset.`,
  });

  const { data: unlocked } = await admin
    .from('verifications')
    .update({
      attempts: 0,
      locked: false,
      status: 'pending',
      last_result: {
        ...(vr.last_result ?? {}),
        lockUntil: null,
        auditLog: nextAudit,
      },
    })
    .eq('id', vr.id)
    .select(VERIFICATION_SAFE_COLUMNS)
    .single();

  return (unlocked as VerificationRow | null) ?? vr;
}

/**
 * Loads or generates 3-5 private ownership verification questions for the lost-report owner.
 * Expected answers stay strictly server-side in `item_private_details`.
 */
export async function GET(_request: Request, context: { params: Promise<{ matchId: string }> }) {
  try {
    const { matchId } = await context.params;
    const { user } = await requireAuthenticatedUser();
    const admin = createAdminSupabaseClient();

    const { data: match, error: mErr } = await admin
      .from('matches')
      .select(
        `
        id, status, score,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id, report_code),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id, report_code, kept_location, location_text)
      `,
      )
      .eq('id', matchId)
      .single();

    if (mErr || !match) throw new AppError('Match not found', 404, 'MATCH_NOT_FOUND');

    const lostItem = (Array.isArray(match.lost_item) ? match.lost_item[0] : match.lost_item) as {
      id: string;
      title: string;
      owner_id: string;
    } | null;

    if (lostItem?.owner_id !== user.id) {
      throw new AppError(
        'Only the lost report owner may access this ownership verification.',
        403,
        'FORBIDDEN',
      );
    }

    const { data: existingVr } = await admin
      .from('verifications')
      .select(VERIFICATION_SAFE_COLUMNS)
      .eq('match_id', matchId)
      .maybeSingle();

    if (existingVr) {
      const resolved = await maybeReleaseExpiredLock(admin, existingVr as VerificationRow);
      return NextResponse.json({ verification: resolved, match });
    }

    const { data: priv } = await admin
      .from('item_private_details')
      .select('details')
      .eq('item_id', lostItem.id)
      .maybeSingle();

    if (!priv?.details) {
      throw new AppError(
        'Owner private details are missing; cannot generate questions.',
        400,
        'MISSING_PRIVATE_DETAILS',
      );
    }

    const generated = await generateVerificationQuestions({
      matchId,
      lostItemId: lostItem.id,
      itemTitle: lostItem.title,
      privateDetails: priv.details as string,
    });

    await admin
      .from('item_private_details')
      .update({ expected_answers: generated.questions })
      .eq('item_id', lostItem.id);

    const safeQuestions = generated.questions.map((q) => ({ id: q.id, prompt: q.prompt }));
    const initAudit = appendAudit(null, {
      event: 'questions_generated',
      attempt: 0,
      status: 'pending',
      summary: `Generated ${safeQuestions.length} private ownership questions (answers isolated server-side).`,
    });

    const { data: createdVr, error: vrErr } = await admin
      .from('verifications')
      .insert({
        match_id: matchId,
        claimant_id: user.id,
        questions: safeQuestions,
        status: 'pending',
        last_result: { auditLog: initAudit },
      })
      .select(VERIFICATION_SAFE_COLUMNS)
      .single();

    if (vrErr || !createdVr) {
      throw new AppError(
        vrErr?.message ?? 'Failed to initialize verification',
        500,
        'VR_INIT_FAILED',
      );
    }

    await Promise.all([
      admin.from('matches').update({ status: 'verifying' }).eq('id', matchId),
      admin.from('items').update({ status: 'verifying' }).eq('id', lostItem.id),
    ]);

    return NextResponse.json({ verification: createdVr, match });
  } catch (err) {
    return apiError(err, 'Verification load error');
  }
}

/**
 * Semantically evaluates verification answers against server-side secrets, enforces the
 * 3-attempt temporary lock, records audit logs, and triggers Recovery Coordinator on pass.
 */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  try {
    const { matchId } = await context.params;
    const { user } = await requireAuthenticatedUser();

    const body: unknown = await request.json();
    const parsed = SubmitAnswersSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError('Provide answers for all verification questions.', 400, 'INVALID_ANSWERS');
    }

    const admin = createAdminSupabaseClient();
    const { data: rawVr, error: vrErr } = await admin
      .from('verifications')
      .select(VERIFICATION_SAFE_COLUMNS)
      .eq('match_id', matchId)
      .single();

    if (vrErr || !rawVr) throw new AppError('Verification record not found', 404, 'VR_NOT_FOUND');

    const vr = await maybeReleaseExpiredLock(admin, rawVr as VerificationRow);
    if (vr.claimant_id !== user.id) throw new AppError('Forbidden', 403, 'FORBIDDEN');

    if (vr.locked || vr.attempts >= vr.max_attempts) {
      const lockUntil = vr.last_result?.lockUntil;
      const minsLeft = lockUntil
        ? Math.max(1, Math.ceil((Date.parse(lockUntil) - Date.now()) / 60000))
        : VERIFICATION_CONFIG.temporaryLockMinutes;
      throw new AppError(
        `Verification temporarily locked after ${vr.max_attempts} failed attempts. Retry in ~${minsLeft} minute(s) or contact staff review.`,
        429,
        'VERIFICATION_LOCKED',
      );
    }

    const { data: match } = await admin
      .from('matches')
      .select(
        `
        id,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id, kept_location, location_text)
      `,
      )
      .eq('id', matchId)
      .single();

    const lostItem = (Array.isArray(match?.lost_item) ? match.lost_item[0] : match?.lost_item) as {
      id: string;
      title: string;
      owner_id: string;
    };
    const foundItem = (
      Array.isArray(match?.found_item) ? match.found_item[0] : match?.found_item
    ) as {
      id: string;
      title: string;
      owner_id: string;
      kept_location: string | null;
      location_text: string;
    };

    const { data: priv } = await admin
      .from('item_private_details')
      .select('details, expected_answers')
      .eq('item_id', lostItem.id)
      .single();

    const judgment = await judgeVerificationAnswers({
      matchId,
      lostItemId: lostItem.id,
      privateDetails: (priv?.details as string) ?? '',
      questionsWithExpected:
        (priv?.expected_answers as Array<{
          id: string;
          prompt: string;
          expected_answer_summary: string;
        }>) ?? [],
      submittedAnswers: parsed.data.answers,
    });

    const nextAttempts = vr.attempts + 1;
    const passed = judgment.passed;
    const locked = !passed && nextAttempts >= vr.max_attempts;
    const nextStatus = passed ? 'passed' : locked ? 'locked' : 'failed';
    const lockUntil = locked
      ? new Date(Date.now() + VERIFICATION_CONFIG.temporaryLockMs).toISOString()
      : null;

    const nextAudit = appendAudit(vr.last_result, {
      event: passed ? 'attempt_passed' : locked ? 'temporary_lock_activated' : 'attempt_failed',
      attempt: nextAttempts,
      status: nextStatus,
      confidence: judgment.confidence,
      summary: judgment.summary,
    });

    const { data: updatedVr } = await admin
      .from('verifications')
      .update({
        attempts: nextAttempts,
        locked,
        status: nextStatus,
        last_result: {
          passed: judgment.passed,
          confidence: judgment.confidence,
          summary: judgment.summary,
          lockUntil,
          auditLog: nextAudit,
        },
      })
      .eq('id', vr.id)
      .select(VERIFICATION_SAFE_COLUMNS)
      .single();

    if (passed) {
      await Promise.all([
        admin.from('matches').update({ status: 'verified' }).eq('id', matchId),
        admin.from('items').update({ status: 'verified' }).in('id', [lostItem.id, foundItem.id]),
        runRecoveryCoordinatorAgent({
          matchId,
          lostItemId: lostItem.id,
          foundItemTitle: foundItem.title,
          keptLocation: foundItem.kept_location ?? foundItem.location_text,
          foundLocation: foundItem.location_text,
        }).catch(() => undefined),
      ]);

      await Promise.all([
        runNotificationAgent({
          recipientUserId: lostItem.owner_id,
          eventType: 'verification_passed',
          itemTitle: lostItem.title,
          itemId: lostItem.id,
          matchId,
          actionPath: `/handovers/${matchId}`,
          contextNote:
            'Ownership verification passed! Present your one-time QR handover code at pickup.',
        }).catch(() => undefined),
        runNotificationAgent({
          recipientUserId: foundItem.owner_id,
          eventType: 'verification_passed',
          itemTitle: foundItem.title,
          itemId: foundItem.id,
          matchId,
          actionPath: `/handovers/${matchId}`,
          contextNote:
            'The claimant passed ownership verification. Coordinate handover and scan their QR code at return.',
        }).catch(() => undefined),
      ]);
    } else {
      await runNotificationAgent({
        recipientUserId: lostItem.owner_id,
        eventType: 'verification_failed',
        itemTitle: lostItem.title,
        itemId: lostItem.id,
        matchId,
        actionPath: `/verify/${matchId}`,
        contextNote: locked
          ? `All ${VERIFICATION_CONFIG.maxAttempts} verification attempts failed. Claim temporarily locked for ${VERIFICATION_CONFIG.temporaryLockMinutes} minutes.`
          : `Verification attempt ${nextAttempts} of ${vr.max_attempts} did not pass.`,
      }).catch(() => undefined);
    }

    return NextResponse.json({ verification: updatedVr, passed });
  } catch (err) {
    return apiError(err, 'Verification evaluation failed');
  }
}
