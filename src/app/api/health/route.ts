import { connection, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function GET() {
  await connection();
  try {
    const db = getDb();
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json(
      {
        ok: true,
        status: 'healthy',
        database: 'postgresql',
        timestamp: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        status: 'unhealthy',
        error: error instanceof Error ? error.message : 'Database connection error',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
