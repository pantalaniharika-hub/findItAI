import { callGeminiStructured, fetchImageAsBase64 } from '@/lib/gemini/client';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { MATCHING_THRESHOLDS } from '@/lib/matching/weights';
import { computeTotalWeightedScore } from '@/lib/matching/scoring';
import { executeAgentRun, VisualComparisonOutputSchema, } from '@/lib/agents/types';

export const MATCHING_SYSTEM_PROMPT = `You are the Matching Agent for FindIt AI.
Compare a Lost item report and a Found item report using their canonical analyses and attached photos (if available).
Return STRICT JSON:
- visual_similarity_confidence: number 0-100 (based strictly on observable appearance and description alignment)
- explanation: clear, plain-English 2-3 sentence explanation of WHY these reports match or partially align
- matching_signals: list of shared traits
- mismatches: list of discrepancies or unconfirmed details (be honest about differences)

Never declare ownership as proven; matching only proposes candidates for private verification.`;

export async function runMatchingAgent(input) {
    const admin = createAdminSupabaseClient();
    const targetType = input.sourceItem.type === 'lost' ? 'found' : 'lost';
    return executeAgentRun({
        agentName: 'Matching Agent',
        itemId: input.sourceItem.id,
        inputSummary: {
            sourceType: input.sourceItem.type,
            targetType,
            category: input.sourceItem.category,
        },
        retries: 1,
        task: async () => {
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
            const candidates = (vectorCandidates ?? []);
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
                // Filter out impossible chronology (found significantly before lost)
                if (!baseEval.validChronology)
                    continue;
                let visualComparison = null;
                let visualWarning = null;
                if (i < topForVisual.length) {
                    try {
                        const images = [];
                        if (lost.image_url) {
                            const img = await fetchImageAsBase64(lost.image_url);
                            if (img)
                                images.push(img);
                        }
                        if (found.image_url) {
                            const img = await fetchImageAsBase64(found.image_url);
                            if (img)
                                images.push(img);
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
                            }),
                            schema: VisualComparisonOutputSchema,
                            images,
                            temperature: 0.15,
                        });
                    }
                    catch (visErr) {
                        visualWarning =
                            visErr instanceof Error
                                ? `Direct visual comparison skipped: ${visErr.message}`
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
                const explanation = visualComparison?.explanation ??
                    `Semantic similarity (${Math.round(Number(cand.similarity ?? 0) * 100)}%) across ${lost.category} reports near ${lost.location_text}.`;
                const { data: matchRow, error: matchErr } = await admin
                    .from('matches')
                    .upsert({
                    lost_item_id: lost.id,
                    found_item_id: found.id,
                    score: finalEval.totalScore,
                    breakdown_json: finalEval.breakdown,
                    explanation,
                    mismatches: [
                        ...(visualComparison?.mismatches ?? []),
                        ...(visualWarning ? [visualWarning] : []),
                    ],
                    status: 'candidate',
                }, { onConflict: 'lost_item_id,found_item_id' })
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
            };
        },
    });
}
