import { NextResponse } from 'next/server';

/**
 * Standardized application error carrying an explicit HTTP status code.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Returns a consistent JSON error response without exposing raw stack traces.
 */
export function apiError(err: unknown, fallbackMessage = 'Request failed', fallbackStatus = 500) {
  if (err instanceof AppError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.statusCode });
  }
  if (err instanceof Error) {
    return NextResponse.json(
      { error: err.message || fallbackMessage, code: 'ERROR' },
      { status: fallbackStatus },
    );
  }
  return NextResponse.json(
    { error: fallbackMessage, code: 'UNKNOWN_ERROR' },
    { status: fallbackStatus },
  );
}

/**
 * Parses bounded pagination parameters (`limit`, `offset`) from URL search params.
 */
export function parsePagination(searchParams: URLSearchParams, defaultLimit = 20, maxLimit = 50) {
  const rawLimit = Number.parseInt(searchParams.get('limit') ?? '', 10);
  const rawOffset = Number.parseInt(searchParams.get('offset') ?? '', 10);
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
  return { limit, offset };
}
