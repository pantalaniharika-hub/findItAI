import { IMAGE_CONFIG } from '@/lib/config/constants';

export const ALLOWED_IMAGE_TYPES: readonly string[] = IMAGE_CONFIG.allowedMimeTypes;
export const MAX_IMAGE_BYTES = IMAGE_CONFIG.maxFileSizeBytes;

/**
 * Strips angle brackets and null bytes, trims whitespace, and bounds string length.
 */
export function sanitizeText(input: string, maxLength = 2000): string {
  return input
    .replace(/[<>]/g, '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Validates MIME type and file size for user-uploaded report images.
 */
export function validateUploadFile(file: { type: string; size: number }): {
  valid: boolean;
  error?: string;
} {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: 'Only JPEG, PNG, and WebP images are permitted.',
    };
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Image size must be between 1 byte and 5 MB.',
    };
  }
  return { valid: true };
}

/**
 * Generates a short human-readable report code (e.g., `LST-2026-4821`).
 */
export function generateReportCode(type: 'lost' | 'found'): string {
  const prefix = type === 'lost' ? 'LST' : 'FND';
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${year}-${rand}`;
}
