import { getServerEnv } from '@/lib/env';

export async function fetchImageAsBase64(imageUrl) {
    if (!imageUrl || !imageUrl.startsWith('http'))
        return null;
    try {
        const res = await fetch(imageUrl);
        if (!res.ok)
            return null;
        const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
        const buffer = Buffer.from(await res.arrayBuffer());
        if (buffer.byteLength > 4_800_000)
            return null;
        return {
            mimeType: contentType,
            base64Data: buffer.toString('base64'),
        };
    }
    catch {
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
    const res = await fetch(endpoint, {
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
    });
    if (!res.ok) {
        const body = await res.text();
        throw new Error(`Gemini API error (${res.status}): ${body.slice(0, 300)}`);
    }
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText || typeof rawText !== 'string') {
        throw new Error('Gemini API returned an empty response payload.');
    }
    const parsedJson = JSON.parse(rawText);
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
    const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: `models/${geminiEmbeddingModel}`,
            content: { parts: [{ text }] },
            outputDimensionality: 768,
        }),
    });
    if (!res.ok) {
        const body = await res.text();
        throw new Error(`Gemini Embedding API error (${res.status}): ${body.slice(0, 250)}`);
    }
    const json = await res.json();
    const values = json?.embedding?.values;
    if (!Array.isArray(values) || values.length === 0) {
        throw new Error('Gemini Embedding API returned an empty vector.');
    }
    return values;
}
