import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { ItemCategory } from '@/lib/config/constants';
import { runVisionAgent } from '@/lib/agents/visionAgent';
import { runItemAnalysisAgent } from '@/lib/agents/itemAnalysisAgent';
import { type MatchableItemRecord, runMatchingAgent } from '@/lib/agents/matchingAgent';
import { runNotificationAgent } from '@/lib/agents/notificationAgent';
import type { VisionOutput } from '@/lib/agents/types';

function parsePgVector(raw: unknown): number[] | null {
  if (Array.isArray(raw)) {
    const nums = raw.map(Number).filter((n) => Number.isFinite(n));
    return nums.length > 0 ? nums : null;
  }
  if (typeof raw === 'string' && raw.startsWith('[')) {
    const nums = raw
      .slice(1, -1)
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    return nums.length > 0 ? nums : null;
  }
  return null;
}

/**
 * End-to-end automated ingestion pipeline triggered when a Lost or Found report is created.
 * Reuses cached `vision_json` and `embedding` when already computed, runs candidate matching
 * against open reports (Smart Watching), and dispatches owner/finder notifications in parallel.
 */
export async function runReportIngestionPipeline(
  itemId: string,
  options: { forceReanalyze?: boolean } = {},
) {
  const admin = createAdminSupabaseClient();
  const { data: item, error } = await admin
    .from('items')
    .select(
      'id, report_code, type, status, category, title, description, image_url, location_text, kept_location, lat, lng, event_time, vision_json, keywords, distinguishing_features, canonical_description, owner_id, embedding',
    )
    .eq('id', itemId)
    .single();

  if (error || !item) {
    throw new Error(`Item ${itemId} not found for pipeline ingestion.`);
  }

  const typedItem = item as MatchableItemRecord & {
    keywords?: string[];
    embedding?: unknown;
  };

  // Step 1: Vision Agent (reuse cached `vision_json` unless forced)
  let visionOutput: VisionOutput | null = typedItem.vision_json ?? null;
  if (!visionOutput || options.forceReanalyze) {
    visionOutput = await runVisionAgent({
      itemId: typedItem.id,
      imageUrl: typedItem.image_url,
      titleHint: typedItem.title,
      categoryHint: typedItem.category,
    });
    if (visionOutput) {
      await admin.from('items').update({ vision_json: visionOutput }).eq('id', typedItem.id);
    }
  }

  // Step 2: Item Analysis Agent + pgvector embedding (reuse cached analysis + embedding if present)
  const cachedEmbedding = parsePgVector(typedItem.embedding);
  let normalizedCategory = typedItem.category as ItemCategory;
  let keywords = typedItem.keywords ?? [];
  let distinguishingFeatures = typedItem.distinguishing_features ?? [];
  let canonicalDescription = typedItem.canonical_description ?? null;
  let embedding = cachedEmbedding;
  let fallbackUsed = false;

  if (!canonicalDescription || !embedding || options.forceReanalyze) {
    const analysis = await runItemAnalysisAgent({
      itemId: typedItem.id,
      type: typedItem.type,
      title: typedItem.title,
      description: typedItem.description,
      category: typedItem.category as ItemCategory,
      locationText: typedItem.location_text,
      visionOutput,
    });
    normalizedCategory = analysis.normalized_category;
    keywords = analysis.keywords;
    distinguishingFeatures = analysis.distinguishing_features;
    canonicalDescription = analysis.canonical_description;
    embedding = analysis.embedding;
    fallbackUsed = analysis.fallbackUsed;

    const itemUpdatePayload: Record<string, unknown> = {
      category: normalizedCategory,
      keywords,
      distinguishing_features: distinguishingFeatures,
      canonical_description: canonicalDescription,
    };
    if (Array.isArray(embedding) && embedding.length > 0) {
      itemUpdatePayload.embedding = `[${embedding.join(',')}]`;
    }

    const { error: updErr } = await admin
      .from('items')
      .update(itemUpdatePayload)
      .eq('id', typedItem.id);
    if (updErr) {
      throw new Error(`Failed to persist item analysis & embedding: ${updErr.message}`);
    }
  }

  // Step 3: Matching Agent (with top-3 parallel Gemini visual comparison)
  const matchResult = await runMatchingAgent({
    sourceItem: {
      ...typedItem,
      category: normalizedCategory,
      distinguishing_features: distinguishingFeatures,
      canonical_description: canonicalDescription,
      vision_json: visionOutput,
      embedding,
    },
  });

  // Step 4: Notification Agent (notify waiting owners and finders concurrently)
  if (matchResult.matchIds.length > 0) {
    const { data: createdMatches } = await admin
      .from('matches')
      .select(
        `
        id,
        score,
        lost_item:items!matches_lost_item_id_fkey(id, title, owner_id),
        found_item:items!matches_found_item_id_fkey(id, title, owner_id)
      `,
      )
      .in('id', matchResult.matchIds);

    const notifyTasks: Array<Promise<unknown>> = [];
    for (const m of createdMatches ?? []) {
      const lostItem = Array.isArray(m.lost_item) ? m.lost_item[0] : m.lost_item;
      const foundItem = Array.isArray(m.found_item) ? m.found_item[0] : m.found_item;

      if (lostItem?.owner_id) {
        notifyTasks.push(
          runNotificationAgent({
            recipientUserId: lostItem.owner_id as string,
            eventType: 'match_found',
            itemTitle: lostItem.title as string,
            itemId: lostItem.id as string,
            matchId: m.id as string,
            actionPath: `/verify/${m.id}`,
            contextNote: `Smart Watching detected a ${m.score}% match candidate. Complete private ownership verification to unlock handover.`,
          }).catch(() => undefined),
        );
      }
      if (foundItem?.owner_id && foundItem.owner_id !== typedItem.owner_id) {
        notifyTasks.push(
          runNotificationAgent({
            recipientUserId: foundItem.owner_id as string,
            eventType: 'match_found',
            itemTitle: foundItem.title as string,
            itemId: foundItem.id as string,
            matchId: m.id as string,
            actionPath: '/matches',
            contextNote: `A matching lost report (${m.score}% alignment) was just filed. Awaiting owner's private verification.`,
          }).catch(() => undefined),
        );
      }
    }
    await Promise.all(notifyTasks);
  }

  return {
    visionOutput,
    analysis: {
      normalized_category: normalizedCategory,
      keywords,
      distinguishing_features: distinguishingFeatures,
      canonical_description: canonicalDescription,
      fallbackUsed,
    },
    matchResult,
  };
}
