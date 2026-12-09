import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { runVisionAgent } from '@/lib/agents/visionAgent';
import { runItemAnalysisAgent } from '@/lib/agents/itemAnalysisAgent';
import { runMatchingAgent } from '@/lib/agents/matchingAgent';
import { runNotificationAgent } from '@/lib/agents/notificationAgent';
/**
 * End-to-end automated pipeline triggered whenever a Lost or Found report is created.
 * 1. Vision Agent (if image present)
 * 2. Item Analysis Agent -> canonical description + pgvector embedding stored on `items`
 * 3. Matching Agent -> pgvector similarity + Gemini visual comparison -> persists `matches`
 * 4. Notification Agent -> notifies owners of top candidate matches via Supabase Realtime + Resend
 */

export async function runReportIngestionPipeline(itemId) {
    const admin = createAdminSupabaseClient();
    const { data: item, error } = await admin
        .from('items')
        .select('*')
        .eq('id', itemId)
        .single();
    if (error || !item) {
        throw new Error(`Item ${itemId} not found for pipeline ingestion.`);
    }
    // Step 1: Vision Agent
    const visionOutput = await runVisionAgent({
        itemId: item.id,
        imageUrl: item.image_url,
        titleHint: item.title,
        categoryHint: item.category,
    });
    if (visionOutput) {
        await admin.from('items').update({ vision_json: visionOutput }).eq('id', item.id);
    }
    // Step 2: Item Analysis Agent + pgvector embedding
    const analysis = await runItemAnalysisAgent({
        itemId: item.id,
        type: item.type,
        title: item.title,
        description: item.description,
        category: item.category,
        locationText: item.location_text,
        visionOutput,
    });
    const embeddingString = `[${analysis.embedding.join(',')}]`;
    const { data: updatedItem, error: updErr } = await admin
        .from('items')
        .update({
        category: analysis.normalized_category,
        keywords: analysis.keywords,
        distinguishing_features: analysis.distinguishing_features,
        canonical_description: analysis.canonical_description,
        embedding: embeddingString,
    })
        .eq('id', item.id)
        .select('*')
        .single();
    if (updErr || !updatedItem) {
        throw new Error(`Failed to persist item analysis & embedding: ${updErr?.message}`);
    }
    // Step 3: Matching Agent
    const matchResult = await runMatchingAgent({
        sourceItem: {
            ...updatedItem,
            embedding: analysis.embedding,
        },
    });
    // Step 4: Notification Agent for top matches
    if (matchResult.matchIds.length > 0) {
        const { data: createdMatches } = await admin
            .from('matches')
            .select('id, score, lost_item:items!matches_lost_item_id_fkey(id, title, owner_id)')
            .in('id', matchResult.matchIds);
        for (const m of createdMatches ?? []) {
            const lostItem = Array.isArray(m.lost_item) ? m.lost_item[0] : m.lost_item;
            if (lostItem?.owner_id) {
                await runNotificationAgent({
                    recipientUserId: lostItem.owner_id,
                    eventType: 'match_found',
                    itemTitle: lostItem.title,
                    itemId: lostItem.id,
                    matchId: m.id,
                    actionPath: `/verify/${m.id}`,
                    contextNote: `A candidate match scored ${m.score}%. Complete private verification to confirm ownership.`,
                }).catch(() => undefined);
            }
        }
    }
    return {
        visionOutput,
        analysis: {
            normalized_category: analysis.normalized_category,
            keywords: analysis.keywords,
            distinguishing_features: analysis.distinguishing_features,
            canonical_description: analysis.canonical_description,
        },
        matchResult,
    };
}
