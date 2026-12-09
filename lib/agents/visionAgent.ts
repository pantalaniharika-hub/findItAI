import { AI_CONFIG } from '@/lib/config/constants';
import { callGeminiStructured, fetchImageAsBase64 } from '@/lib/gemini/client';
import { executeAgentRun, type VisionOutput, VisionOutputSchema } from '@/lib/agents/types';

export const VISION_SYSTEM_PROMPT = `You are the Vision Agent for FindIt AI (a campus & public-space lost-and-found detective).
Inspect the provided item image carefully and return STRICT JSON matching the required schema:
- object_type: concise object noun phrase
- colours: visible primary and accent colours
- material: visible surface material (e.g., leather, anodized aluminum, polycarbonate, canvas)
- brand_or_logo: exact brand/logo text ONLY if clearly legible in the image, otherwise null
- shape: concise shape/form description
- visible_text: array of clearly legible text strings on the item, or []
- condition: visible wear/condition
- unique_marks: visible stickers, scratches, scuffs, engravings, or stitching anomalies
- confidence: integer 0-100 reflecting visual clarity

CRITICAL RULE: Never invent, guess, or hallucinate details you cannot directly observe in the image.`;

export interface VisionAgentInput {
  itemId: string;
  imageUrl?: string | null;
  titleHint: string;
  categoryHint: string;
}

/**
 * Vision Agent: extracts observable visual traits from an item image using Gemini Multimodal,
 * or records a fast text-only skip run when no image is present.
 */
export async function runVisionAgent(input: VisionAgentInput): Promise<VisionOutput | null> {
  if (!input.imageUrl) {
    await executeAgentRun({
      agentName: 'Vision Agent',
      itemId: input.itemId,
      inputSummary: {
        hasImage: false,
        mode: 'text-only',
        categoryHint: input.categoryHint,
      },
      retries: 0,
      task: async () => ({
        skipped: true,
        mode: 'text-only',
        summary: 'No photo uploaded — proceeding with text-only AI analysis & matching.',
      }),
    });
    return null;
  }

  return executeAgentRun<VisionOutput>({
    agentName: 'Vision Agent',
    itemId: input.itemId,
    inputSummary: {
      hasImage: true,
      mode: 'multimodal',
      categoryHint: input.categoryHint,
    },
    retries: 1,
    task: async () => {
      const inlineImage = await fetchImageAsBase64(input.imageUrl ?? '');
      if (!inlineImage) {
        throw new Error('Unable to download uploaded item image for Gemini Vision analysis.');
      }
      return callGeminiStructured({
        systemPrompt: VISION_SYSTEM_PROMPT,
        userPrompt: `Analyze this uploaded image of a reported item (user title hint: "${input.titleHint}", category hint: "${input.categoryHint}"). Return strict JSON.`,
        schema: VisionOutputSchema,
        images: [inlineImage],
        temperature: 0.1,
        maxOutputTokens: AI_CONFIG.compactMaxOutputTokens,
      });
    },
  });
}
