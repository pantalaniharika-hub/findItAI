import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { generateVerificationQuestions, judgeVerificationAnswers, } from '@/lib/agents/verificationAgent';
import { runNotificationAgent } from '@/lib/agents/notificationAgent';
import { runRecoveryCoordinatorAgent } from '@/lib/agents/recoveryAgent';
const SubmitAnswersSchema = z.object({
    answers: z
        .array(z.object({
        questionId: z.string(),
        answer: z.string().min(1).max(600),
    }))
        .min(1),
});

export async function GET(_request, context) {
    try {
        const { matchId } = await context.params;
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user)
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const admin = createAdminSupabaseClient();
        const { data: match, error: mErr } = await admin
            .from('matches')
            .select(`
        *,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id, report_code),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id, report_code, kept_location, location_text)
      `)
            .eq('id', matchId)
            .single();
        if (mErr || !match) {
            return NextResponse.json({ error: 'Match not found' }, { status: 404 });
        }
        const lostItem = Array.isArray(match.lost_item) ? match.lost_item[0] : match.lost_item;
        if (lostItem?.owner_id !== user.id) {
            return NextResponse.json({ error: 'Only the lost report owner may access this ownership verification.' }, { status: 403 });
        }
        const { data: existingVr } = await admin
            .from('verifications')
            .select('id, match_id, claimant_id, questions, attempts, max_attempts, locked, last_result, status, created_at')
            .eq('match_id', matchId)
            .maybeSingle();
        if (existingVr) {
            return NextResponse.json({ verification: existingVr, match });
        }
        const { data: priv } = await admin
            .from('item_private_details')
            .select('details')
            .eq('item_id', lostItem.id)
            .maybeSingle();
        if (!priv?.details) {
            return NextResponse.json({ error: 'Owner private details are missing; cannot generate questions.' }, { status: 400 });
        }
        const generated = await generateVerificationQuestions({
            matchId,
            lostItemId: lostItem.id,
            itemTitle: lostItem.title,
            privateDetails: priv.details,
        });
        await admin
            .from('item_private_details')
            .update({ expected_answers: generated.questions })
            .eq('item_id', lostItem.id);
        const safeQuestions = generated.questions.map((q) => ({
            id: q.id,
            prompt: q.prompt,
        }));
        const { data: createdVr, error: vrErr } = await admin
            .from('verifications')
            .insert({
            match_id: matchId,
            claimant_id: user.id,
            questions: safeQuestions,
            status: 'pending',
        })
            .select('id, match_id, claimant_id, questions, attempts, max_attempts, locked, last_result, status, created_at')
            .single();
        if (vrErr || !createdVr) {
            return NextResponse.json({ error: vrErr?.message ?? 'Failed to initialize verification' }, { status: 500 });
        }
        await admin.from('matches').update({ status: 'verifying' }).eq('id', matchId);
        await admin.from('items').update({ status: 'verifying' }).eq('id', lostItem.id);
        return NextResponse.json({ verification: createdVr, match });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Verification load error' }, { status: 500 });
    }
}

export async function POST(request, context) {
    try {
        const { matchId } = await context.params;
        const supabase = await createServerSupabaseClient();
        const { data: { user }, } = await supabase.auth.getUser();
        if (!user)
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const body = await request.json();
        const parsed = SubmitAnswersSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: 'Provide answers for all verification questions.' }, { status: 400 });
        }
        const admin = createAdminSupabaseClient();
        const { data: vr, error: vrErr } = await admin
            .from('verifications')
            .select('*')
            .eq('match_id', matchId)
            .single();
        if (vrErr || !vr) {
            return NextResponse.json({ error: 'Verification record not found' }, { status: 404 });
        }
        if (vr.claimant_id !== user.id) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        if (vr.locked || vr.attempts >= vr.max_attempts) {
            return NextResponse.json({ error: 'Verification attempts exhausted (max 3). This claim is locked for staff review.' }, { status: 429 });
        }
        const { data: match } = await admin
            .from('matches')
            .select(`
        *,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id, kept_location, location_text)
      `)
            .eq('id', matchId)
            .single();
        const lostItem = Array.isArray(match?.lost_item) ? match.lost_item[0] : match?.lost_item;
        const foundItem = Array.isArray(match?.found_item) ? match.found_item[0] : match?.found_item;
        const { data: priv } = await admin
            .from('item_private_details')
            .select('details, expected_answers')
            .eq('item_id', lostItem.id)
            .single();
        const judgment = await judgeVerificationAnswers({
            matchId,
            lostItemId: lostItem.id,
            privateDetails: priv?.details ?? '',
            questionsWithExpected: (priv?.expected_answers ?? []),
            submittedAnswers: parsed.data.answers,
        });
        const nextAttempts = vr.attempts + 1;
        const passed = judgment.passed;
        const locked = !passed && nextAttempts >= vr.max_attempts;
        const nextStatus = passed ? 'passed' : locked ? 'locked' : 'failed';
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
            },
        })
            .eq('id', vr.id)
            .select('id, match_id, claimant_id, questions, attempts, max_attempts, locked, last_result, status')
            .single();
        if (passed) {
            await admin.from('matches').update({ status: 'verified' }).eq('id', matchId);
            await admin
                .from('items')
                .update({ status: 'verified' })
                .in('id', [lostItem.id, foundItem.id]);
            await runRecoveryCoordinatorAgent({
                matchId,
                lostItemId: lostItem.id,
                foundItemTitle: foundItem.title,
                keptLocation: foundItem.kept_location ?? foundItem.location_text,
                foundLocation: foundItem.location_text,
            }).catch(() => undefined);
            await Promise.all([
                runNotificationAgent({
                    recipientUserId: lostItem.owner_id,
                    eventType: 'verification_passed',
                    itemTitle: lostItem.title,
                    itemId: lostItem.id,
                    matchId,
                    actionPath: `/handovers/${matchId}`,
                    contextNote: 'Ownership verification passed! Coordinate safe campus handover now.',
                }).catch(() => undefined),
                runNotificationAgent({
                    recipientUserId: foundItem.owner_id,
                    eventType: 'verification_passed',
                    itemTitle: foundItem.title,
                    itemId: foundItem.id,
                    matchId,
                    actionPath: `/handovers/${matchId}`,
                    contextNote: 'The claimant passed ownership verification. Coordinate handover.',
                }).catch(() => undefined),
            ]);
        }
        else {
            await runNotificationAgent({
                recipientUserId: lostItem.owner_id,
                eventType: 'verification_failed',
                itemTitle: lostItem.title,
                itemId: lostItem.id,
                matchId,
                actionPath: `/verify/${matchId}`,
                contextNote: locked
                    ? 'All 3 verification attempts failed. Claim locked; contact staff on Admin Console if needed.'
                    : `Verification attempt ${nextAttempts} of ${vr.max_attempts} did not pass.`,
            }).catch(() => undefined);
        }
        return NextResponse.json({ verification: updatedVr, passed });
    }
    catch (err) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Verification evaluation failed' }, { status: 500 });
    }
}
