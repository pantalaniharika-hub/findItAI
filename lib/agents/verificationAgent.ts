import { AI_CONFIG } from '@/lib/config/constants';
import { callGeminiStructured } from '@/lib/gemini/client';
import {
  executeAgentRun,
  type VerificationJudgeOutput,
  VerificationJudgeOutputSchema,
  type VerificationQuestionsOutput,
  VerificationQuestionsOutputSchema,
} from '@/lib/agents/types';

export const VERIFICATION_QUESTION_SYSTEM_PROMPT = `You are the Verification Agent for FindIt AI.
Generate 3 to 5 private ownership verification questions using ONLY the lost item owner's confidential details.
CRITICAL SECURITY RULES:
1. NEVER reveal, hint at, or leak the expected answer inside the question prompt.
2. Questions must be answerable only by the genuine owner (e.g., lock-screen wallpaper, internal pocket contents, hidden engravings, serial suffix).
3. Return STRICT JSON with { "questions": [{ "id", "prompt", "expected_answer_summary" }] }.`;

export const VERIFICATION_JUDGE_SYSTEM_PROMPT = `You are the Verification Judge for FindIt AI.
Evaluate the claimant's submitted answers semantically against the owner's confidential details and expected answer summaries.
- Accept semantic equivalents and natural phrasing (not rigid exact string matching).
- NEVER reveal expected answers or tell the user which individual question was right or wrong.
- Return STRICT JSON: { "passed": boolean, "confidence": number (0-100), "summary": string (neutral, non-leaking feedback) }.`;

/**
 * Verification Agent (Question Generator): generates 3-5 private verification questions
 * derived exclusively from the owner's isolated private clues.
 */
export async function generateVerificationQuestions(params: {
  matchId: string;
  lostItemId: string;
  itemTitle: string;
  privateDetails: string;
}): Promise<VerificationQuestionsOutput> {
  return executeAgentRun({
    agentName: 'Verification Agent',
    itemId: params.lostItemId,
    matchId: params.matchId,
    inputSummary: { action: 'generate_questions', itemTitle: params.itemTitle },
    retries: 1,
    task: async () =>
      callGeminiStructured({
        systemPrompt: VERIFICATION_QUESTION_SYSTEM_PROMPT,
        userPrompt: JSON.stringify({
          item_title: params.itemTitle,
          owner_private_details: params.privateDetails,
        }),
        schema: VerificationQuestionsOutputSchema,
        temperature: 0.2,
        maxOutputTokens: AI_CONFIG.compactMaxOutputTokens,
      }),
  });
}

/**
 * Verification Agent (Semantic Judge): evaluates claimant answers against isolated server-side
 * secrets and returns pass/fail + confidence without leaking expected answers.
 */
export async function judgeVerificationAnswers(params: {
  matchId: string;
  lostItemId: string;
  privateDetails: string;
  questionsWithExpected: Array<{ id: string; prompt: string; expected_answer_summary: string }>;
  submittedAnswers: Array<{ questionId: string; answer: string }>;
}): Promise<VerificationJudgeOutput> {
  return executeAgentRun({
    agentName: 'Verification Agent',
    itemId: params.lostItemId,
    matchId: params.matchId,
    inputSummary: {
      action: 'judge_answers',
      answerCount: params.submittedAnswers.length,
    },
    retries: 1,
    task: async () =>
      callGeminiStructured({
        systemPrompt: VERIFICATION_JUDGE_SYSTEM_PROMPT,
        userPrompt: JSON.stringify({
          confidential_owner_details: params.privateDetails,
          questions_and_expected: params.questionsWithExpected,
          claimant_answers: params.submittedAnswers,
        }),
        schema: VerificationJudgeOutputSchema,
        temperature: 0.1,
        maxOutputTokens: AI_CONFIG.compactMaxOutputTokens,
      }),
  });
}
