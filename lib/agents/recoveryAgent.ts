import { AI_CONFIG } from '@/lib/config/constants';
import { callGeminiStructured } from '@/lib/gemini/client';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { executeAgentRun, RecoveryProposalOutputSchema } from '@/lib/agents/types';

export const RECOVERY_SYSTEM_PROMPT = `You are the Recovery Coordinator Agent for FindIt AI.
After ownership verification passes, propose safe public handover options based on where the found item is currently kept, suggest 2-3 practical daytime time slots, and provide concise safety guidelines.
Return STRICT JSON: { "recommended_method": "pickup"|"chat", "proposed_location", "suggested_slots": string[], "safety_instructions": string[] }.`;

/**
 * Recovery Coordinator Agent: initializes a safe pickup proposal and suggested slots
 * immediately after ownership verification passes.
 */
export async function runRecoveryCoordinatorAgent(params: {
  matchId: string;
  lostItemId: string;
  foundItemTitle: string;
  keptLocation: string;
  foundLocation: string;
}) {
  const admin = createAdminSupabaseClient();

  return executeAgentRun({
    agentName: 'Recovery Coordinator Agent',
    itemId: params.lostItemId,
    matchId: params.matchId,
    inputSummary: {
      keptLocation: params.keptLocation,
      foundLocation: params.foundLocation,
    },
    retries: 1,
    task: async () => {
      const proposal = await callGeminiStructured({
        systemPrompt: RECOVERY_SYSTEM_PROMPT,
        userPrompt: JSON.stringify({
          item: params.foundItemTitle,
          kept_location: params.keptLocation,
          found_location: params.foundLocation,
          current_iso: new Date().toISOString(),
        }),
        schema: RecoveryProposalOutputSchema,
        temperature: 0.25,
        maxOutputTokens: AI_CONFIG.compactMaxOutputTokens,
      });

      const { data: handover, error } = await admin
        .from('handovers')
        .upsert(
          {
            match_id: params.matchId,
            method: proposal.recommended_method,
            location: proposal.proposed_location,
            suggested_slots: proposal.suggested_slots,
            status: 'proposed',
            contact_shared: true,
          },
          { onConflict: 'match_id' },
        )
        .select('id')
        .single();

      if (error) {
        throw new Error(`Failed to persist handover proposal: ${error.message}`);
      }

      return {
        handoverId: handover.id as string,
        proposedLocation: proposal.proposed_location,
        suggestedSlots: proposal.suggested_slots,
        safetyInstructions: proposal.safety_instructions,
      };
    },
  });
}
