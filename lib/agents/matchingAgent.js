import { callGeminiStructured, fetchImageAsBase64 } from '@/lib/gemini/client';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { MATCHING_THRESHOLDS } from '@/lib/matching/weights';
import { computeTotalWeightedScore } from '@/lib/matching/scoring';
import { executeAgentRun, VisualComparisonOutputSchema } from '@/lib/agents/types';

export const MATCHING_SYSTEM_PROMPT = `You are the Matching Agent for FindIt AI.
Compare a Lost item report and a Found item report using their canonical analyses and attached photos (if available).
Return STRICT JSON:
- visual_similarity_confidence: number 0-100 (based strictly on observable appearance and description alignment)
- explanation: clear, plain-English 2-3 sentence explanation of WHY these reports match or partially align
- matching_signals: list of shared traits
- mismatches: list of discrepancies or unconfirmed details (be honest about differences)

Never declare ownership as proven; matching only proposes candidates for private verification.`;

function simpleTextSimilarity(a, b) {
  const tok = (s) =>
    new Set(
      String(s || '')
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

export async function runMatchingAgent(input) {
  const admin = createAdminSupabaseClient();
  const targetType = input.sourceItem.type === 'lost' ? 'found' : 'lost';
  const hasEmbedding = Array.isArray(input.sourceItem.embedding) && input.sourceItem.embedding.length > 0;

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
      let candidates = [];

      if (hasEmbedding) {
        const vectorParam = `[${input.sourceItem.embedding.join(',')}]`;
        const { data: vectorCandidates, error: rpcErr } = await admin.rpc('match_items_by_embedding', {
          query_embedding: vectorParam,
          target_type: targetType,
          exclude_owner_id: input.sourceItem.owner_id,
          match_threshold: MATCHING_THRESHOLDS.vectorCandidateMinSimilarity,
          match_count: MATCHING_THRESHOLDS.maxCandidatesFromVector,
        });
        if (rpcErr) {
          throw new Error(`pgvector similarity search failed: ${rpcErr.message}`);
        }
        candidates = vectorCandidates ?? [];
      } else {
        // Text-only Smart Watching fallback over open/active reports when embeddings are unavailable
        const { data: fallbackItems, error: fbErr } = await admin
          .from('items')
          .select('id, report_code, type, status, category, title, description, image_url, location_text, kept_location, lat, lng, event_time, vision_json, keywords, distinguishing_features, canonical_description, owner_id')
          .eq('type', targetType)
          .in('status', ['open', 'match_found', 'verifying'])
          .neq('owner_id', input.sourceItem.owner_id)
          .order('created_at', { ascending: false })
          .limit(MATCHING_THRESHOLDS.maxCandidatesFromVector);
        if (fbErr) {
          throw new Error(`Fallback candidate query failed: ${fbErr.message}`);
        }
        const srcText = `${input.sourceItem.title} ${input.sourceItem.canonical_description ?? input.sourceItem.description}`;
        candidates = (fallbackItems ?? []).map((cand) => ({
          ...cand,
          similarity: simpleTextSimilarity(srcText, `${cand.title} ${cand.canonical_description ?? cand.description}`),
        }));
      }

      const topForVisual = candidates.slice(0, MATCHING_THRESHOLDS.topVisualComparisonCount);
      const savedMatches = [];

      for (let i = 0; i < candidates.length; i++) {
        const cand = candidates[i];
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

        if (!baseEval.validChronology) continue;

        let visualComparison = null;
        let visualWarning = null;
        if (i < topForVisual.length) {
          try {
            const images = [];
            if (lost.image_url) {
              const img = await fetchImageAsBase64(lost.image_url);
              if (img) images.push(img);
            }
            if (found.image_url) {
              const img = await fetchImageAsBase64(found.image_url);
              if (img) images.push(img);
            }

            visualComparison = await callGeminiStructured({
              systemPrompt: MATCHING_SYSTEM_PROMPT,
              userPrompt: JSON.stringify({
                lost_item: {
                  title: lost.title,
                  category: lost.category,
                  canonical_description: lost.canonical_description ?? lost.description,
                  vision: lost.vision_json,
                  location: lost.location_text,
                  event_time: lost.event_time,
                },
                found_item: {
                  title: found.title,
                  category: found.category,
                  canonical_description: found.canonical_description ?? found.description,
                  vision: found.vision_json,
                  location: found.location_text,
                  event_time: found.event_time,
                },
                pgvector_cosine_similarity: cand.similarity,
                has_both_images: images.length === 2,
              }),
              schema: VisualComparisonOutputSchema,
              images,
              temperature: 0.15,
            });
          } catch (visErr) {
            visualWarning =
              visErr instanceof Error
                ? `Direct AI comparison fallback: ${visErr.message}`
                : 'Direct visual comparison unavailable.';
          }
        }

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

        const heuristicMismatches = [];
        if (lost.category !== found.category) {
          heuristicMismatches.push(`Categories differ (${lost.category} vs ${found.category}).`);
        }
        if (finalEval.breakdown.locationProximity < 8) {
          heuristicMismatches.push(`Locations only partially overlap (${lost.location_text} vs ${found.location_text}).`);
        }
        if (!lost.image_url || !found.image_url) {
          heuristicMismatches.push('One report has no uploaded photo — matched via text-only path.');
        }

        const combinedMismatches = [
          ...new Set([
            ...(visualComparison?.mismatches ?? []),
            ...heuristicMismatches,
            ...(visualWarning ? [visualWarning] : []),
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
          .select('*')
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
        candidatesEvaluated: candidates.length,
        matchesPersisted: savedMatches.length,
        matchIds: savedMatches.map((m) => m.id),
        smartWatching: savedMatches.length === 0 ? 'Report stays open and watching future arrivals.' : 'Matches queued.',
      };
    },
  });
}
