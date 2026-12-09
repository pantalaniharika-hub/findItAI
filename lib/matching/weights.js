/**
 * Single configuration source of truth for FindIt AI matching weights and thresholds.
 * Factor weights sum to 100%.
 */

export const MATCHING_WEIGHTS = {
    semanticVisualSimilarity: 0.45, // pgvector cosine + Gemini visual comparison (45%)
    categoryCompatibility: 0.15, // exact or compatible category (15%)
    locationProximity: 0.15, // geo distance or location text overlap (15%)
    timeProximity: 0.15, // found after lost within reasonable window (15%)
    distinguishingFeatures: 0.10, // feature/keyword intersection (10%)
};

export const MATCHING_THRESHOLDS = {
    vectorCandidateMinSimilarity: 0.35,
    maxCandidatesFromVector: 12,
    topVisualComparisonCount: 4,
    minimumMatchScoreToPersist: 45,
};
