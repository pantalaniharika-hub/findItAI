/**
 * Single centralized configuration source for FindIt AI matching weights,
 * thresholds, AI timeouts, verification locks, pagination, and image limits.
 */

export const ITEM_CATEGORIES = [
  'Electronics',
  'ID Cards',
  'Wallets',
  'Bags',
  'Books',
  'Keys',
  'Accessories',
  'Clothing',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

/** Factor weights for candidate scoring (must sum to 1.0 / 100%). */
export const MATCHING_WEIGHTS = {
  semanticVisualSimilarity: 0.45,
  categoryCompatibility: 0.15,
  locationProximity: 0.15,
  timeProximity: 0.15,
  distinguishingFeatures: 0.1,
} as const;

/** Matching pipeline thresholds and candidate budgets. */
export const MATCHING_THRESHOLDS = {
  vectorCandidateMinSimilarity: 0.35,
  maxCandidatesFromVector: 12,
  topVisualComparisonCount: 3, // Expensive Gemini image comparison limited to top 3 candidates
  minimumMatchScoreToPersist: 45,
  chronologyToleranceHours: 2,
} as const;

/** Ownership verification rate-limit and temporary lock settings. */
export const VERIFICATION_CONFIG = {
  maxAttempts: 3,
  temporaryLockMinutes: 30,
  temporaryLockMs: 30 * 60 * 1000,
  maxAuditEntries: 15,
} as const;

/** Gemini server-side request timeouts, retries, and token caps. */
export const AI_CONFIG = {
  structuredTimeoutMs: 20_000,
  embeddingTimeoutMs: 14_000,
  imageFetchTimeoutMs: 10_000,
  maxRetries: 2,
  defaultMaxOutputTokens: 1024,
  compactMaxOutputTokens: 640,
  maxImageBytes: 4_800_000,
} as const;

/** Client-side image compression and storage upload limits. */
export const IMAGE_CONFIG = {
  maxDimensionPx: 1280,
  compressionQuality: 0.8,
  maxFileSizeBytes: 5 * 1024 * 1024,
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
} as const;

/** API list pagination defaults. */
export const PAGINATION_CONFIG = {
  defaultLimit: 20,
  maxLimit: 50,
} as const;
