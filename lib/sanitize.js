export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function sanitizeText(input, maxLength = 2000) {
    return input
        .replace(/[<>]/g, '')
        .replace(/\u0000/g, '')
        .trim()
        .slice(0, maxLength);
}

export function validateUploadFile(file) {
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

export function generateReportCode(type) {
    const prefix = type === 'lost' ? 'LST' : 'FND';
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${year}-${rand}`;
}
