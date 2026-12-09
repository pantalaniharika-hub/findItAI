import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => ({
    from: () => ({
      insert: () => ({
        select: () => ({
          single: async () => ({ data: { id: 'run-1' }, error: null }),
        }),
      }),
      update: () => ({
        eq: async () => ({ error: null }),
      }),
    }),
  }),
}));

vi.mock('@/lib/gemini/client', () => ({
  callGeminiStructured: vi.fn(async (params: { userPrompt: string }) => {
    const parsed = JSON.parse(params.userPrompt) as {
      claimant_answers?: Array<{ answer: string }>;
    };
    const text = (parsed.claimant_answers ?? []).map((a) => a.answer.toLowerCase()).join(' ');
    if (text.includes('copper') || text.includes('7742')) {
      return {
        passed: true,
        confidence: 95,
        summary: 'Submitted details semantically align with owner records.',
      };
    }
    return {
      passed: false,
      confidence: 18,
      summary: 'Submitted answers did not match private verification criteria.',
    };
  }),
}));

import { judgeVerificationAnswers } from '@/lib/agents/verificationAgent';

describe('Verification Agent Answer Judging (mocked Gemini)', () => {
  it('passes semantically aligned answers and logs run without exposing secrets', async () => {
    const res = await judgeVerificationAnswers({
      matchId: 'match-1',
      lostItemId: 'item-1',
      privateDetails: 'Copper 0.73mm guitar pick inside pocket and serial ending 7742',
      questionsWithExpected: [
        {
          id: 'q1',
          prompt: 'What is inside the pocket?',
          expected_answer_summary: 'copper guitar pick',
        },
        { id: 'q2', prompt: 'What are the last 4 digits?', expected_answer_summary: '7742' },
        { id: 'q3', prompt: 'What brand of pick is it?', expected_answer_summary: 'Dunlop' },
      ],
      submittedAnswers: [
        { questionId: 'q1', answer: 'a copper pick' },
        { questionId: 'q2', answer: '7742' },
        { questionId: 'q3', answer: 'Dunlop' },
      ],
    });
    expect(res.passed).toBe(true);
    expect(res.confidence).toBeGreaterThanOrEqual(90);
  });

  it('rejects incorrect answers with non-leaking neutral summary', async () => {
    const res = await judgeVerificationAnswers({
      matchId: 'match-1',
      lostItemId: 'item-1',
      privateDetails: 'Copper 0.73mm guitar pick inside pocket and serial ending 7742',
      questionsWithExpected: [
        {
          id: 'q1',
          prompt: 'What is inside the pocket?',
          expected_answer_summary: 'copper guitar pick',
        },
        { id: 'q2', prompt: 'What are the last 4 digits?', expected_answer_summary: '7742' },
        { id: 'q3', prompt: 'What brand of pick is it?', expected_answer_summary: 'Dunlop' },
      ],
      submittedAnswers: [
        { questionId: 'q1', answer: 'keys' },
        { questionId: 'q2', answer: '0000' },
        { questionId: 'q3', answer: 'unknown' },
      ],
    });
    expect(res.passed).toBe(false);
    expect(res.summary).not.toContain('7742');
    expect(res.summary).not.toContain('guitar');
  });
});
