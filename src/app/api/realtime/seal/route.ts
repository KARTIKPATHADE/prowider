import { connection, NextResponse } from 'next/server';
import { sealDashboardLiveQueries } from '@/lib/neon-realtime';

async function buildSealedResponse() {
  try {
    const sealed = await sealDashboardLiveQueries();
    return NextResponse.json(
      {
        ok: true,
        ...sealed,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to seal Neon Realtime queries.',
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  await connection();
  return buildSealedResponse();
}

export async function POST() {
  return buildSealedResponse();
}
