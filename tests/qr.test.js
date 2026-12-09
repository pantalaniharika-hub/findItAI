import { describe, it, expect } from 'vitest';
import { createOneTimeHandoverCode, verifyOneTimeHandoverCode } from '../lib/qr';

describe('one-time QR handover verification', () => {
  it('generates deterministic bound code and validates raw & URL payloads', () => {
    const code = createOneTimeHandoverCode('ho-123', 'match-456');
    expect(code).toMatch(/^FINDIT-QR-[A-F0-9]{12}$/);
    expect(verifyOneTimeHandoverCode('ho-123', 'match-456', code)).toBe(true);
    expect(
      verifyOneTimeHandoverCode(
        'ho-123',
        'match-456',
        `https://findit-detective.vercel.app/handovers/match-456?qr=${code}`,
      ),
    ).toBe(true);
  });

  it('rejects codes bound to other handovers or invalid formats', () => {
    const code = createOneTimeHandoverCode('ho-123', 'match-456');
    expect(verifyOneTimeHandoverCode('ho-999', 'match-456', code)).toBe(false);
    expect(verifyOneTimeHandoverCode('ho-123', 'match-456', 'FINDIT-QR-000000000000')).toBe(false);
    expect(verifyOneTimeHandoverCode('ho-123', 'match-456', '')).toBe(false);
  });
});
