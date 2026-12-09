import { describe, expect, it } from 'vitest';
import { sanitizeText, validateUploadFile, MAX_IMAGE_BYTES } from '@/lib/sanitize';
describe('Sanitization & Upload Security', () => {
    it('strips angle brackets and trims text safely', () => {
        expect(sanitizeText('  <script>alert(1)</script>Wallet  ')).toBe('scriptalert(1)/scriptWallet');
    });
    it('enforces JPEG/PNG/WebP and 5 MB max image limit', () => {
        expect(validateUploadFile({ type: 'image/svg+xml', size: 100 }).valid).toBe(false);
        expect(validateUploadFile({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 }).valid).toBe(false);
        expect(validateUploadFile({ type: 'image/jpeg', size: 2048 }).valid).toBe(true);
    });
});
