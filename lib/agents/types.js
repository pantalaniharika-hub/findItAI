import { z } from 'zod';
import { ITEM_CATEGORIES } from '@/lib/env';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const VisionOutputSchema = z.object({
    object_type: z.string(),
    colours: z.array(z.string()),
    material: z.string(),
    brand_or_logo: z.string().nullable(),
    shape: z.string(),
    visible_text: z.array(z.string()),
    condition: z.string(),
    unique_marks: z.array(z.string()),
    confidence: z.number().min(0).max(100),
});

export const ItemAnalysisOutputSchema = z.object({
    normalized_category: z.enum(ITEM_CATEGORIES),
    keywords: z.array(z.string()),
    distinguishing_features: z.array(z.string()),
    canonical_description: z.string().min(10),
});

export const VisualComparisonOutputSchema = z.object({
    visual_similarity_confidence: z.number().min(0).max(100),
    explanation: z.string(),
    matching_signals: z.array(z.string()),
    mismatches: z.array(z.string()),
});

export const VerificationQuestionsOutputSchema = z.object({
    questions: z
        .array(z.object({
        id: z.string(),
        prompt: z.string().min(8),
        expected_answer_summary: z.string().min(2),
    }))
        .min(3)
        .max(5),
});

export const VerificationJudgeOutputSchema = z.object({
    passed: z.boolean(),
    confidence: z.number().min(0).max(100),
    summary: z.string(),
});

export const NotificationCopyOutputSchema = z.object({
    title: z.string().max(120),
    message: z.string().max(400),
    email_subject: z.string().max(140),
    email_body_html: z.string(),
});

export const RecoveryProposalOutputSchema = z.object({
    recommended_method: z.enum(['pickup', 'chat']),
    proposed_location: z.string(),
    suggested_slots: z.array(z.string()).min(2).max(4),
    safety_instructions: z.array(z.string()),
});
/**
 * Persists `agent_runs` lifecycle (`running` -> `completed` / `failed`) with automatic retry.
 */

export async function executeAgentRun(params) {
    const admin = createAdminSupabaseClient();
    const startedAt = Date.now();
    const { data: runRow } = await admin
        .from('agent_runs')
        .insert({
        item_id: params.itemId ?? null,
        match_id: params.matchId ?? null,
        agent_name: params.agentName,
        input_summary: params.inputSummary,
        status: 'running',
    })
        .select('id')
        .single();
    const maxAttempts = (params.retries ?? 1) + 1;
    let lastError;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const output = await params.task();
            const durationMs = Date.now() - startedAt;
            if (runRow?.id) {
                await admin
                    .from('agent_runs')
                    .update({
                    status: 'completed',
                    output: output,
                    duration_ms: durationMs,
                })
                    .eq('id', runRow.id);
            }
            return output;
        }
        catch (err) {
            lastError = err;
            if (attempt < maxAttempts) {
                await new Promise((r) => setTimeout(r, 400 * attempt));
            }
        }
    }
    const errMsg = lastError instanceof Error ? lastError.message : 'Agent execution failed';
    const durationMs = Date.now() - startedAt;
    if (runRow?.id) {
        await admin
            .from('agent_runs')
            .update({
            status: 'failed',
            error_message: errMsg,
            duration_ms: durationMs,
        })
            .eq('id', runRow.id);
    }
    throw lastError instanceof Error ? lastError : new Error(errMsg);
}
