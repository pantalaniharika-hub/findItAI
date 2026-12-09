import { NextResponse } from 'next/server';
import { getIntegrationReadiness } from '@/lib/env';

/** Returns public readiness flags for Supabase, Gemini, and optional Resend integrations. */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      integrations: getIntegrationReadiness(),
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
      },
    },
  );
}
