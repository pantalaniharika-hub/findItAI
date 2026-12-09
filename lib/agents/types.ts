import { z } from 'zod';
import { ITEM_CATEGORIES } from '@/lib/config/constants';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export type AgentName =
  | 'Vision Agent'
  | 'Item Analysis Agent'
  | 'Matching Agent'
  | 'Verification Agent'
  | 'Notification Agent'
  | 'Recovery Coordinator Agent';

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
export type VisionOutput = z.infer<typeof VisionOutputSchema>;

export const ItemAnalysisOutputSchema = z.object({
  normalized_category: z.enum(ITEM_CATEGORIES),
  keywords: z.array(z.string()),
  distinguishing_features: z.array(z.string()),
  canonical_description: z.string().min(10),
});
export type ItemAnalysisOutput = z.infer<typeof ItemAnalysisOutputSchema>;

export const VisualComparisonOutputSchema = z.object({
  visual_similarity_confidence: z.number().min(0).max(100),
  explanation: z.string(),
  matching_signals: z.array(z.string()),
  mismatches: z.array(z.string()),
});
export type VisualComparisonOutput = z.infer<typeof VisualComparisonOutputSchema>;

export const VerificationQuestionsOutputSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string(),
        prompt: z.string().min(8),
        expected_answer_summary: z.string().min(2),
      }),
    )
    .min(3)
    .max(5),
});
export type VerificationQuestionsOutput = z.infer<typeof VerificationQuestionsOutputSchema>;

export const VerificationJudgeOutputSchema = z.object({
  passed: z.boolean(),
  confidence: z.number().min(0).max(100),
  summary: z.string(),
});
export type VerificationJudgeOutput = z.infer<typeof VerificationJudgeOutputSchema>;

export const NotificationCopyOutputSchema = z.object({
  title: z.string().max(120),
  message: z.string().max(400),
  email_subject: z.string().max(140),
  email_body_html: z.string(),
});
export type NotificationCopyOutput = z.infer<typeof NotificationCopyOutputSchema>;

export const RecoveryProposalOutputSchema = z.object({
  recommended_method: z.enum(['pickup', 'chat']),
  proposed_location: z.string(),
  suggested_slots: z.array(z.string()).min(2).max(4),
  safety_instructions: z.array(z.string()),
});
export type RecoveryProposalOutput = z.infer<typeof RecoveryProposalOutputSchema>;

/**
 * Persists `agent_runs` lifecycle (`running` -> `completed` / `failed`) with automatic retry
 * and duration tracking for live Realtime observability.
 */
export async function executeAgentRun<T extends Record<string, unknown>>(params: {
  agentName: AgentName;
  itemId?: string | null;
  matchId?: string | null;
  inputSummary: Record<string, unknown>;
  retries?: number;
  task: () => Promise<T>;
}): Promise<T> {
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
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const output = await params.task();
      const durationMs = Date.now() - startedAt;
      if (runRow?.id) {
        await admin
          .from('agent_runs')
          .update({
            status: 'completed',
            output,
            duration_ms: durationMs,
          })
          .eq('id', runRow.id);
      }
      return output;
    } catch (err) {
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
