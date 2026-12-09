import { AI_CONFIG, MATCHING_THRESHOLDS } from '@/lib/config/constants';
import {
  callGeminiStructured,
  fetchImageAsBase64,
  type GeminiInlineImage,
} from '@/lib/gemini/client';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { areCategoriesCompatible, computeTotalWeightedScore } from '@/lib/matching/scoring';
import {
  executeAgentRun,
  type VisionOutput,
  type VisualComparisonOutput,
  VisualComparisonOutputSchema,
} from '@/lib/agents/types';

export const MATCHING_SYSTEM_PROMPT = `You are the Matching Agent for FindIt AI.
Compare a Lost item report and a Found item report using their canonical analyses and attached photos (if available).
Return STRICT JSON:
- visual_similarity_confidence: number 0-100 (based strictly on observable appearance and description alignment)
- explanation: clear, plain-English 2-3 sentence explanation of WHY these reports match or partially align
- matching_signals: list of shared traits
- mismatches: list of discrepancies or unconfirmed details (be honest about differences)

Never declare ownership as proven; matching only proposes candidates for private verification.`;

export interface MatchableItemRecord {
  id: string;
  report_code: string;
  type: 'lost' | 'found';
  status: string;
  category: string;
  title: string;
  description: string;
  image_url: string | null;
  location_text: string;
  kept_location: string | null;
  lat: number | null;
  lng: number | null;
  event_time: string;
  vision_json: VisionOutput | null;
  distinguishing_features: string[];
  canonical_description: string | null;
  owner_id: string;
  embedding?: number[] | null;
}

interface CandidateWithSimilarity extends MatchableItemRecord {
  similarity: number;
}

function simpleTextSimilarity(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3),
    );
  const setA = tok(a);
  const setB = tok(b);
  if (setA.size === 0 || setB.size === 0) return 0.35;
  let hits = 0;
  for (const w of setA) if (setB.has(w)) hits++;
  return Math.min(0.95, Math.max(0.3, hits / Math.min(setA.size, setB.size)));
}

async function runVisualPairComparison(params: {
  lost: MatchableItemRecord;
  found: MatchableItemRecord;
  similarity: number;
  sourceItemId: string;
  sourceImage: GeminiInlineImage | null;
}): Promise<{ comparison: VisualComparisonOutput | null; warning: string | null }> {
  try {
    const images: GeminiInlineImage[] = [];
    if (params.lost.id === params.sourceItemId && params.sourceImage) {
      images.push(params.sourceImage);
    } else if (params.lost.image_url) {
      const img = await fetchImageAsBase64(params.lost.image_url);
      if (img) images.push(img);
    }

    if (params.found.id === params.sourceItemId && params.sourceImage) {
      images.push(params.sourceImage);
    } else if (params.found.image_url) {
      const img = await fetchImageAsBase64(params.found.image_url);
      if (img) images.push(img);
    }

    const comparison = await callGeminiStructured({
      systemPrompt: MATCHING_SYSTEM_PROMPT,
      userPrompt: JSON.stringify({
        lost_item: {
          title: params.lost.title,
          category: params.lost.category,
          canonical_description: params.lost.canonical_description ?? params.lost.description,
          vision: params.lost.vision_json,
          location: params.lost.location_text,
          event_time: params.lost.event_time,
        },
        found_item: {
          title: params.found.title,
          category: params.found.category,
          canonical_description: params.found.canonical_description ?? params.found.description,
          vision: params.found.vision_json,
          location: params.found.location_text,
          event_time: params.found.event_time,
        },
        pgvector_cosine_similarity: params.similarity,
        has_both_images: images.length === 2,
      }),
      schema: VisualComparisonOutputSchema,
      images,
      temperature: 0.15,
      maxOutputTokens: AI_CONFIG.compactMaxOutputTokens,
    });
    return { comparison, warning: null };
  } catch (visErr) {
    return {
      comparison: null,
      warning:
        visErr instanceof Error
          ? `Direct AI comparison fallback: ${visErr.message}`
          : 'Direct visual comparison unavailable.',
    };
  }
}

/**
 * Matching Agent: retrieves opposite-pool candidates via pgvector (or text-only fallback),
 * pre-filters by compatible category & chronology, runs top-3 Gemini visual comparisons
 * concurrently via `Promise.all`, and persists scored explanations & discrepancies.
 */
export async function runMatchingAgent(input: { sourceItem: MatchableItemRecord }) {
  const admin = createAdminSupabaseClient();
  const targetType = input.sourceItem.type === 'lost' ? 'found' : 'lost';
  const hasEmbedding =
    Array.isArray(input.sourceItem.embedding) && input.sourceItem.embedding.length > 0;

  return executeAgentRun({
    agentName: 'Matching Agent',
    itemId: input.sourceItem.id,
    inputSummary: {
      sourceType: input.sourceItem.type,
      targetType,
      category: input.sourceItem.category,
      mode: hasEmbedding ? 'pgvector+text' : 'text-only-fallback',
    },
    retries: 1,
    task: async () => {
      let rawCandidates: CandidateWithSimilarity[] = [];

      if (hasEmbedding && input.sourceItem.embedding) {
        const vectorParam = `[${input.sourceItem.embedding.join(',')}]`;
        const { data: vectorCandidates, error: rpcErr } = await admin.rpc(
          'match_items_by_embedding',
          {
            query_embedding: vectorParam,
            target_type: targetType,
            exclude_owner_id: input.sourceItem.owner_id,
            match_threshold: MATCHING_THRESHOLDS.vectorCandidateMinSimilarity,
            match_count: MATCHING_THRESHOLDS.maxCandidatesFromVector,
          },
        );
        if (rpcErr) {
          throw new Error(`pgvector similarity search failed: ${rpcErr.message}`);
        }
        rawCandidates = (vectorCandidates ?? []) as CandidateWithSimilarity[];
      } else {
        const { data: fallbackItems, error: fbErr } = await admin
          .from('items')
          .select(
            'id, report_code, type, status, category, title, description, image_url, location_text, kept_location, lat, lng, event_time, vision_json, distinguishing_features, canonical_description, owner_id',
          )
          .eq('type', targetType)
          .in('status', ['open', 'match_found', 'verifying'])
          .neq('owner_id', input.sourceItem.owner_id)
          .order('created_at', { ascending: false })
          .limit(MATCHING_THRESHOLDS.maxCandidatesFromVector);
        if (fbErr) {
          throw new Error(`Fallback candidate query failed: ${fbErr.message}`);
        }
        const srcText = `${input.sourceItem.title} ${input.sourceItem.canonical_description ?? input.sourceItem.description}`;
        rawCandidates = ((fallbackItems ?? []) as MatchableItemRecord[]).map((cand) => ({
          ...cand,
          similarity: simpleTextSimilarity(
            srcText,
            `${cand.title} ${cand.canonical_description ?? cand.description}`,
          ),
        }));
      }

      // Pre-filter by compatible category & valid chronology before Gemini comparison
      const prefiltered = rawCandidates
        .map((cand) => {
          const lost = input.sourceItem.type === 'lost' ? input.sourceItem : cand;
          const found = input.sourceItem.type === 'found' ? input.sourceItem : cand;
          const baseEval = computeTotalWeightedScore({
            vectorSimilarity: Number(cand.similarity ?? 0.5),
            catA: lost.category,
            catB: found.category,
            locA: lost.location_text,
            locB: found.location_text,
            latA: lost.lat,
            lngA: lost.lng,
            latB: found.lat,
            lngB: found.lng,
            lostTime: lost.event_time,
            foundTime: found.event_time,
            featuresA: lost.distinguishing_features ?? [],
            featuresB: found.distinguishing_features ?? [],
          });
          return { cand, lost, found, baseEval };
        })
        .filter(
          (entry) =>
            entry.baseEval.validChronology &&
            areCategoriesCompatible(entry.lost.category, entry.found.category),
        )
        .sort((a, b) => b.baseEval.totalScore - a.baseEval.totalScore);

      // Fetch the source item's image ONCE, then run top-3 visual comparisons in parallel
      const sourceImage = input.sourceItem.image_url
        ? await fetchImageAsBase64(input.sourceItem.image_url)
        : null;

      const topCount = MATCHING_THRESHOLDS.topVisualComparisonCount;
      const topComparisons = await Promise.all(
        prefiltered.slice(0, topCount).map((entry) =>
          runVisualPairComparison({
            lost: entry.lost,
            found: entry.found,
            similarity: Number(entry.cand.similarity ?? 0.5),
            sourceItemId: input.sourceItem.id,
            sourceImage,
          }),
        ),
      );

      const savedMatches: Array<{ id: string }> = [];
      for (let i = 0; i < prefiltered.length; i++) {
        const { cand, lost, found } = prefiltered[i];
        const visRes =
          i < topComparisons.length ? topComparisons[i] : { comparison: null, warning: null };
        const visualComparison = visRes.comparison;

        const finalEval = computeTotalWeightedScore({
          vectorSimilarity: Number(cand.similarity ?? 0.5),
          visualMatchConfidence: visualComparison?.visual_similarity_confidence,
          catA: lost.category,
          catB: found.category,
          locA: lost.location_text,
          locB: found.location_text,
          latA: lost.lat,
          lngA: lost.lng,
          latB: found.lat,
          lngB: found.lng,
          lostTime: lost.event_time,
          foundTime: found.event_time,
          featuresA: lost.distinguishing_features ?? [],
          featuresB: found.distinguishing_features ?? [],
        });

        if (finalEval.totalScore < MATCHING_THRESHOLDS.minimumMatchScoreToPersist) {
          continue;
        }

        const heuristicMismatches: string[] = [];
        if (lost.category !== found.category) {
          heuristicMismatches.push(`Categories differ (${lost.category} vs ${found.category}).`);
        }
        if (finalEval.breakdown.locationProximity < 8) {
          heuristicMismatches.push(
            `Locations only partially overlap (${lost.location_text} vs ${found.location_text}).`,
          );
        }
        if (!lost.image_url || !found.image_url) {
          heuristicMismatches.push(
            'One report has no uploaded photo — matched via text-only path.',
          );
        }

        const combinedMismatches = [
          ...new Set([
            ...(visualComparison?.mismatches ?? []),
            ...heuristicMismatches,
            ...(visRes.warning ? [visRes.warning] : []),
          ]),
        ];

        const explanation =
          visualComparison?.explanation ??
          `Semantic similarity (${Math.round(Number(cand.similarity ?? 0) * 100)}%) across ${lost.category} reports near ${lost.location_text}.`;

        const { data: matchRow, error: matchErr } = await admin
          .from('matches')
          .upsert(
            {
              lost_item_id: lost.id,
              found_item_id: found.id,
              score: finalEval.totalScore,
              breakdown_json: {
                ...finalEval.breakdown,
                matchingSignals: visualComparison?.matching_signals ?? [],
                textOnlyPath: !lost.image_url || !found.image_url,
              },
              explanation,
              mismatches: combinedMismatches,
              status: 'candidate',
            },
            { onConflict: 'lost_item_id,found_item_id' },
          )
          .select('id')
          .single();

        if (!matchErr && matchRow) {
          savedMatches.push(matchRow);
          await admin
            .from('items')
            .update({ status: 'match_found' })
            .in('id', [lost.id, found.id])
            .eq('status', 'open');
        }
      }

      return {
        candidatesEvaluated: prefiltered.length,
        matchesPersisted: savedMatches.length,
        matchIds: savedMatches.map((m) => m.id),
        smartWatching:
          savedMatches.length === 0
            ? 'Report stays open and watching future arrivals.'
            : 'Matches queued.',
      };
    },
  });
}
