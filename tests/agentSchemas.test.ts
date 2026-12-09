import { describe, expect, it } from 'vitest';
import {
  ItemAnalysisOutputSchema,
  NotificationCopyOutputSchema,
  RecoveryProposalOutputSchema,
  VerificationJudgeOutputSchema,
  VerificationQuestionsOutputSchema,
  VisionOutputSchema,
  VisualComparisonOutputSchema,
} from '@/lib/agents/types';
import {
  AdminOverrideSchema,
  CreateItemSchema,
  SubmitAnswersSchema,
  UpdateHandoverSchema,
} from '@/lib/validation/schemas';

describe('Zod Agent Output & API Validation Schemas', () => {
  it('validates Vision Agent structured JSON', () => {
    const parsed = VisionOutputSchema.safeParse({
      object_type: 'Over-ear wireless headphones',
      colours: ['midnight blue', 'black'],
      material: 'polycarbonate',
      brand_or_logo: 'Sony',
      shape: 'over-ear folding',
      visible_text: ['SONY'],
      condition: 'good',
      unique_marks: ['scuff on left hinge'],
      confidence: 91,
    });
    expect(parsed.success).toBe(true);
  });

  it('validates Item Analysis & Visual Comparison outputs', () => {
    expect(
      ItemAnalysisOutputSchema.safeParse({
        normalized_category: 'Electronics',
        keywords: ['sony', 'headphones', 'anc'],
        distinguishing_features: ['scuff on left hinge'],
        canonical_description: 'Midnight blue Sony wireless over-ear headphones in good condition.',
      }).success,
    ).toBe(true);

    expect(
      VisualComparisonOutputSchema.safeParse({
        visual_similarity_confidence: 88,
        explanation: 'Both images show dark navy Sony over-ear headphones in a hard case.',
        matching_signals: ['color', 'brand'],
        mismatches: [],
      }).success,
    ).toBe(true);
  });

  it('enforces 3 to 5 questions in Verification Agent and validates judge/notification/recovery schemas', () => {
    expect(
      VerificationQuestionsOutputSchema.safeParse({
        questions: [
          {
            id: 'q1',
            prompt: 'What item is inside the mesh pocket?',
            expected_answer_summary: 'guitar pick',
          },
          {
            id: 'q2',
            prompt: 'What are the last 4 digits of the serial?',
            expected_answer_summary: '7742',
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      VerificationJudgeOutputSchema.safeParse({
        passed: true,
        confidence: 92,
        summary: 'Claimant responses align semantically with owner details.',
      }).success,
    ).toBe(true);

    expect(
      NotificationCopyOutputSchema.safeParse({
        title: 'Possible Match Found',
        message: 'A found item matches your report.',
        email_subject: 'FindIt AI Match Alert',
        email_body_html: '<p>Check your dashboard.</p>',
      }).success,
    ).toBe(true);

    expect(
      RecoveryProposalOutputSchema.safeParse({
        recommended_method: 'pickup',
        proposed_location: 'Security Desk Block A',
        suggested_slots: ['Tomorrow 10:00 AM', 'Tomorrow 2:00 PM'],
        safety_instructions: ['Bring student ID'],
      }).success,
    ).toBe(true);
  });

  it('validates API request schemas strictly', () => {
    expect(
      CreateItemSchema.safeParse({
        type: 'lost',
        title: 'Navy Wallet',
        description: 'Slim bifold leather wallet lost near cafeteria.',
        category: 'Wallets',
        location_text: 'Central Cafeteria',
        event_time: '2026-12-09T10:00:00Z',
        image_url: '',
      }).success,
    ).toBe(true);

    expect(
      SubmitAnswersSchema.safeParse({
        answers: [{ questionId: 'q1', answer: 'Blue guitar pick' }],
      }).success,
    ).toBe(true);

    expect(
      UpdateHandoverSchema.safeParse({
        action: 'redeem_qr',
        qrCode: 'FINDIT-QR-ABCDEF123456',
      }).success,
    ).toBe(true);

    expect(
      AdminOverrideSchema.safeParse({
        matchId: 'not-a-uuid',
        status: 'verified',
      }).success,
    ).toBe(false);
  });
});
