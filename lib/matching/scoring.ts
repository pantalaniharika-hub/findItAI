import { MATCHING_THRESHOLDS, MATCHING_WEIGHTS } from '@/lib/config/constants';

export interface BreakdownScores {
  semanticVisualSimilarity: number;
  categoryCompatibility: number;
  locationProximity: number;
  timeProximity: number;
  distinguishingFeatures: number;
}

const COMPATIBLE_CATEGORIES: Record<string, readonly string[]> = {
  Electronics: ['Accessories', 'Other'],
  Wallets: ['Accessories', 'Bags'],
  'ID Cards': ['Wallets', 'Accessories'],
  Bags: ['Clothing', 'Accessories'],
  Accessories: ['Electronics', 'Wallets', 'Keys'],
};

/** Computes great-circle distance in kilometers between two lat/lng coordinates. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Checks whether two item categories are identical or mutually compatible for pre-filtering. */
export function areCategoriesCompatible(catA: string, catB: string): boolean {
  if (catA === catB) return true;
  return Boolean(
    COMPATIBLE_CATEGORIES[catA]?.includes(catB) || COMPATIBLE_CATEGORIES[catB]?.includes(catA),
  );
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2),
  );
}

function tokenOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let hits = 0;
  for (const item of a) if (b.has(item)) hits += 1;
  return hits / Math.min(a.size, b.size);
}

/** Scores category alignment out of `categoryCompatibility * 100`. */
export function computeCategoryScore(catA: string, catB: string): number {
  const max = MATCHING_WEIGHTS.categoryCompatibility * 100;
  if (catA === catB) return max;
  if (COMPATIBLE_CATEGORIES[catA]?.includes(catB)) return Math.round(max * 0.5 * 10) / 10;
  return 0;
}

/** Scores location proximity via GPS Haversine distance or text token overlap. */
export function computeLocationScore(params: {
  locA: string;
  locB: string;
  latA?: number | null;
  lngA?: number | null;
  latB?: number | null;
  lngB?: number | null;
}): number {
  const max = MATCHING_WEIGHTS.locationProximity * 100;
  if (
    typeof params.latA === 'number' &&
    typeof params.lngA === 'number' &&
    typeof params.latB === 'number' &&
    typeof params.lngB === 'number'
  ) {
    const km = haversineKm(params.latA, params.lngA, params.latB, params.lngB);
    if (km <= 0.25) return max;
    if (km <= 1) return Math.round(max * 0.8 * 10) / 10;
    if (km <= 3) return Math.round(max * 0.5 * 10) / 10;
    if (km <= 10) return Math.round(max * 0.25 * 10) / 10;
    return 0;
  }
  const sim = tokenOverlap(tokenize(params.locA), tokenize(params.locB));
  return Math.round(sim * max * 10) / 10;
}

/** Enforces chronology (`found` after `lost` within tolerance) and scores time proximity. */
export function computeTimeScore(
  lostIso: string,
  foundIso: string,
): { score: number; validChronology: boolean } {
  const max = MATCHING_WEIGHTS.timeProximity * 100;
  const lostMs = new Date(lostIso).getTime();
  const foundMs = new Date(foundIso).getTime();
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { score: Math.round(max * 0.4), validChronology: true };
  }
  const toleranceMs = MATCHING_THRESHOLDS.chronologyToleranceHours * 3600 * 1000;
  if (foundMs < lostMs - toleranceMs) {
    return { score: 0, validChronology: false };
  }
  const hoursDiff = Math.max(0, (foundMs - lostMs) / 3600000);
  if (hoursDiff <= 6) return { score: max, validChronology: true };
  if (hoursDiff <= 24) return { score: Math.round(max * 0.85 * 10) / 10, validChronology: true };
  if (hoursDiff <= 72) return { score: Math.round(max * 0.65 * 10) / 10, validChronology: true };
  if (hoursDiff <= 168) return { score: Math.round(max * 0.4 * 10) / 10, validChronology: true };
  return { score: Math.round(max * 0.2 * 10) / 10, validChronology: true };
}

/** Scores overlap between distinguishing feature lists extracted by Item Analysis. */
export function computeFeatureScore(featuresA: string[], featuresB: string[]): number {
  const max = MATCHING_WEIGHTS.distinguishingFeatures * 100;
  const setA = tokenize(featuresA.join(' '));
  const setB = tokenize(featuresB.join(' '));
  return Math.round(tokenOverlap(setA, setB) * max * 10) / 10;
}

/**
 * Computes the weighted multi-factor match score (0-100), breakdown, and chronology validity
 * between a lost-item and found-item report.
 */
export function computeTotalWeightedScore(params: {
  vectorSimilarity: number;
  visualMatchConfidence?: number;
  catA: string;
  catB: string;
  locA: string;
  locB: string;
  latA?: number | null;
  lngA?: number | null;
  latB?: number | null;
  lngB?: number | null;
  lostTime: string;
  foundTime: string;
  featuresA: string[];
  featuresB: string[];
}): {
  totalScore: number;
  breakdown: BreakdownScores;
  validChronology: boolean;
} {
  const maxSem = MATCHING_WEIGHTS.semanticVisualSimilarity * 100;
  const visualNormalized =
    typeof params.visualMatchConfidence === 'number'
      ? params.vectorSimilarity * 0.45 + (params.visualMatchConfidence / 100) * 0.55
      : params.vectorSimilarity;
  const semanticVisualSimilarity =
    Math.round(Math.min(1, Math.max(0, visualNormalized)) * maxSem * 10) / 10;
  const categoryCompatibility = computeCategoryScore(params.catA, params.catB);
  const locationProximity = computeLocationScore({
    locA: params.locA,
    locB: params.locB,
    latA: params.latA,
    lngA: params.lngA,
    latB: params.latB,
    lngB: params.lngB,
  });
  const timeRes = computeTimeScore(params.lostTime, params.foundTime);
  const distinguishingFeatures = computeFeatureScore(params.featuresA, params.featuresB);
  const totalScore = Math.min(
    100,
    Math.round(
      (semanticVisualSimilarity +
        categoryCompatibility +
        locationProximity +
        timeRes.score +
        distinguishingFeatures) *
        10,
    ) / 10,
  );
  return {
    totalScore,
    breakdown: {
      semanticVisualSimilarity,
      categoryCompatibility,
      locationProximity,
      timeProximity: timeRes.score,
      distinguishingFeatures,
    },
    validChronology: timeRes.validChronology,
  };
}
