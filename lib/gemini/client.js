import { getServerEnv } from '@/lib/env';

const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

/**
 * Wraps fetch with an AbortController timeout and exponential-backoff retries
 * for transient network and rate-limit errors.
 */
async function fetchWithRetry(url, init, { timeoutMs = 20000, retries = 2 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok && RETRYABLE_STATUSES.has(res.status) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
    }
  }
  if (lastErr?.name === 'AbortError') {
    throw new Error(`AI request timed out after ${Math.round(timeoutMs / 1000)}s. Please retry.`);
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network error while contacting AI service.');
}

export async function fetchImageAsBase64(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('http')) return null;
  try {
    const res = await fetchWithRetry(imageUrl, {}, { timeoutMs: 10000, retries: 1 });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength > 4_800_000) return null;
    return {
      mimeType: contentType,
      base64Data: buffer.toString('base64'),
    };
  } catch {
    return null;
  }
}

export async function callGeminiStructured(params) {
  if (typeof window !== 'undefined') {
    throw new Error('Gemini API calls must run server-side only.');
  }
  const { geminiApiKey, geminiModel } = getServerEnv();
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }
  const parts = [{ text: params.userPrompt }];
  for (const img of params.images ?? []) {
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.base64Data,
      },
    });
  }
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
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
        },
      }),
    },
    { timeoutMs: 22000, retries: 2 },
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${body.slice(0, 240)}`);
  }
  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Gemini API returned an empty response payload.');
  }
  const cleanText = rawText.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
  const parsedJson = JSON.parse(cleanText);
  return params.schema.parse(parsedJson);
}

export async function generateGeminiEmbedding(text) {
  if (typeof window !== 'undefined') {
    throw new Error('Gemini embeddings must run server-side only.');
  }
  const { geminiApiKey, geminiEmbeddingModel } = getServerEnv();
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured for embeddings.');
  }
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiEmbeddingModel)}:embedContent?key=${encodeURIComponent(geminiApiKey)}`;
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
    { timeoutMs: 15000, retries: 2 },
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini Embedding API error (${res.status}): ${body.slice(0, 220)}`);
  }
  const json = await res.json();
  const values = json?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Gemini Embedding API returned an empty vector.');
  }
  return values;
}
