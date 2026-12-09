import { NextResponse } from 'next/server';
import { getIntegrationReadiness } from '@/lib/env';

export async function GET() {
    return NextResponse.json({
        ok: true,
        integrations: getIntegrationReadiness(),
        timestamp: new Date().toISOString(),
    });
}
