import { describe, expect, it } from 'vitest';
import { MATCHING_WEIGHTS } from '@/lib/matching/weights';
import { computeTimeScore, computeTotalWeightedScore } from '@/lib/matching/scoring';
describe('Matching Engine Config & Weighted Scoring', () => {
    it('sums single-config matching weights to exactly 1.0 (100%)', () => {
        const sum = Object.values(MATCHING_WEIGHTS).reduce((acc, w) => acc + w, 0);
        expect(sum).toBeCloseTo(1.0, 6);
    });
    it('rejects impossible chronology when found_time is significantly before lost_time', () => {
        const res = computeTimeScore('2026-12-08T14:00:00Z', '2026-12-08T08:00:00Z');
        expect(res.validChronology).toBe(false);
        expect(res.score).toBe(0);
    });
    it('computes high weighted score for aligned category, location, time, and vector similarity', () => {
        const res = computeTotalWeightedScore({
            vectorSimilarity: 0.9,
            visualMatchConfidence: 92,
            catA: 'Electronics',
            catB: 'Electronics',
            locA: 'Central Library 3rd Floor',
            locB: 'Central Library 3rd Floor Study Carrel',
            lostTime: '2026-12-08T10:00:00Z',
            foundTime: '2026-12-08T11:30:00Z',
            featuresA: ['sony', 'midnight blue', 'zip case'],
            featuresB: ['sony', 'zip case', 'hinge mark'],
        });
        expect(res.validChronology).toBe(true);
        expect(res.totalScore).toBeGreaterThan(80);
    });
});
