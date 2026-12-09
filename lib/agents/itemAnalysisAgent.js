import { callGeminiStructured, generateGeminiEmbedding } from '@/lib/gemini/client';
import { executeAgentRun, ItemAnalysisOutputSchema } from '@/lib/agents/types';

export const ITEM_ANALYSIS_SYSTEM_PROMPT = `You are the Item Analysis Agent for FindIt AI.
Merge the user's text report with the Vision Agent's visual observations (if present) into one normalized, search-ready canonical representation.
Return STRICT JSON:
- normalized_category: one of ["Electronics", "ID Cards", "Wallets", "Bags", "Books", "Keys", "Accessories", "Clothing", "Other"]
- keywords: 6 to 14 searchable keywords and synonyms (lowercase)
- distinguishing_features: concise list of observable identifying attributes (never invent missing details)
- canonical_description: one clean, objective paragraph combining type, color, material, brand, condition, and visible traits suitable for semantic embedding.`;

function extractFallbackKeywords(title, description, category) {
  const words = `${title} ${description} ${category}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  return [...new Set(words)].slice(0, 12);
}

export async function runItemAnalysisAgent(input) {
  return executeAgentRun({
    agentName: 'Item Analysis Agent',
    itemId: input.itemId,
    inputSummary: {
      type: input.type,
      title: input.title,
      mode: input.visionOutput ? 'multimodal' : 'text-only',
    },
    retries: 1,
    task: async () => {
      let analysis;
      let fallbackUsed = false;

      try {
        analysis = await callGeminiStructured({
          systemPrompt: ITEM_ANALYSIS_SYSTEM_PROMPT,
          userPrompt: JSON.stringify({
            report_type: input.type,
            title: input.title,
            user_description: input.description,
            user_category: input.category,
            location: input.locationText,
            vision_observation: input.visionOutput,
          }),
          schema: ItemAnalysisOutputSchema,
          temperature: 0.15,
        });
      } catch {
        fallbackUsed = true;
        analysis = {
          normalized_category: input.category,
          keywords: extractFallbackKeywords(input.title, input.description, input.category),
          distinguishing_features: input.visionOutput?.unique_marks ?? [],
          canonical_description: `${input.category}: ${input.title}. ${input.description} (Reported near ${input.locationText}).`,
        };
      }

      let embedding = null;
      try {
        const embeddingText = `${analysis.normalized_category} | ${input.title} | ${analysis.canonical_description} | Keywords: ${analysis.keywords.join(', ')}`;
        embedding = await generateGeminiEmbedding(embeddingText);
      } catch {
        embedding = null;
      }

      return {
        ...analysis,
        embedding,
        fallbackUsed,
        textOnly: !input.visionOutput,
      };
    },
  });
}
