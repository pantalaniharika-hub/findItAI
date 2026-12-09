import type { z } from 'zod';
import { AI_CONFIG } from '@/lib/config/constants';
import { getServerEnv } from '@/lib/env';

export interface GeminiInlineImage {
  mimeType: string;
  base64Data: string;
}

const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

/**
 * Executes an HTTP request with a bounded AbortController timeout and exponential-backoff retries.
 */
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: { timeoutMs: number; retries: number },
): Promise<Response> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= options.retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok && RETRYABLE_STATUSES.has(res.status) && attempt < options.retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < options.retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
    }
  }
  if (lastErr instanceof Error && lastErr.name === 'AbortError') {
    throw new Error(
      `AI request timed out after ${Math.round(options.timeoutMs / 1000)}s. Please retry.`,
    );
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Network error while contacting AI service.');
}

/**
 * Downloads an image URL (up to `AI_CONFIG.maxImageBytes`) and encodes it as base64 for Gemini.
 */
export async function fetchImageAsBase64(imageUrl: string): Promise<GeminiInlineImage | null> {
  if (!imageUrl || !imageUrl.startsWith('http')) return null;
  try {
    const res = await fetchWithRetry(
      imageUrl,
      {},
      { timeoutMs: AI_CONFIG.imageFetchTimeoutMs, retries: 1 },
    );
    if (!res.ok) return null;
    const contentType =
      (res.headers.get('content-type') || 'image/jpeg').split(';')[0] ?? 'image/jpeg';
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength > AI_CONFIG.maxImageBytes) return null;
    return {
      mimeType: contentType,
      base64Data: buffer.toString('base64'),
    };
  } catch {
    return null;
  }
}

/**
 * Calls Google Gemini (`GEMINI_MODEL`) server-side with strict JSON schema validation,
 * bounded `maxOutputTokens`, timeout, and retry backoff.
 */
export async function callGeminiStructured<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  images?: GeminiInlineImage[];
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<T> {
  if (typeof window !== 'undefined') {
    throw new Error('Gemini API calls must run server-side only.');
  }
  const { geminiApiKey, geminiModel } = getServerEnv();
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }

  const parts: Array<Record<string, unknown>> = [{ text: params.userPrompt }];
  for (const img of params.images ?? []) {
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.base64Data,
      },
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    geminiModel,
  )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

  const res = await fetchWithRetry(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: params.systemPrompt }],
        },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: params.temperature ?? 0.15,
          maxOutputTokens: params.maxOutputTokens ?? AI_CONFIG.defaultMaxOutputTokens,
        },
      }),
    },
    { timeoutMs: AI_CONFIG.structuredTimeoutMs, retries: AI_CONFIG.maxRetries },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${body.slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Gemini API returned an empty response payload.');
  }
  const cleanText = rawText.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
  const parsedJson: unknown = JSON.parse(cleanText);
  return params.schema.parse(parsedJson);
}

/**
 * Generates a 768-dimensional semantic embedding vector via `GEMINI_EMBEDDING_MODEL`.
 */
export async function generateGeminiEmbedding(text: string): Promise<number[]> {
  if (typeof window !== 'undefined') {
    throw new Error('Gemini embeddings must run server-side only.');
  }
  const { geminiApiKey, geminiEmbeddingModel } = getServerEnv();
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured for embeddings.');
  }
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    geminiEmbeddingModel,
  )}:embedContent?key=${encodeURIComponent(geminiApiKey)}`;

  const res = await fetchWithRetry(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: `models/${geminiEmbeddingModel}`,
        content: { parts: [{ text }] },
        outputDimensionality: 768,
      }),
    },
    { timeoutMs: AI_CONFIG.embeddingTimeoutMs, retries: AI_CONFIG.maxRetries },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini Embedding API error (${res.status}): ${body.slice(0, 220)}`);
  }

  const json = (await res.json()) as { embedding?: { values?: number[] } };
  const values = json.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Gemini Embedding API returned an empty vector.');
  }
  return values;
}
