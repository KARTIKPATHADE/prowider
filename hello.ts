import { attachDatabasePool } from '@neon/functions';
import { Pool } from 'pg';

const rawUrl = process.env.DATABASE_URL ?? '';
const connectionString = rawUrl.includes('sslmode=require')
  ? rawUrl.replace('sslmode=require', 'sslmode=verify-full')
  : rawUrl;

const pool = connectionString ? new Pool({ connectionString, max: 5 }) : null;
if (pool) {
  attachDatabasePool(pool);
}

export default async function hello(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!pool) {
    return Response.json(
      {
        ok: false,
        service: 'neon-function-hello',
        error: 'DATABASE_URL is not configured in function runtime.',
      },
      { status: 500 }
    );
  }

  try {
    const dbCheck = await pool.query<{ db: string }>('SELECT current_database() AS db');
    let stats: { providers: number; remainingQuota: number; leads: number } | null = null;
    let schemaReady = true;

    try {
      const [provRes, leadsRes] = await Promise.all([
        pool.query<{ providers: number; remaining_quota: number }>(
          'SELECT COUNT(*)::int AS providers, COALESCE(SUM("remainingQuota"), 0)::int AS remaining_quota FROM "providers"'
        ),
        pool.query<{ leads: number }>('SELECT COUNT(*)::int AS leads FROM "leads"'),
      ]);
      stats = {
        providers: provRes.rows[0]?.providers ?? 0,
        remainingQuota: provRes.rows[0]?.remaining_quota ?? 0,
        leads: leadsRes.rows[0]?.leads ?? 0,
      };
    } catch {
      schemaReady = false;
    }

    return Response.json({
      ok: true,
      message: 'Hello from Neon Functions',
      service: 'neon-function-hello',
      path: url.pathname,
      branch: process.env.NEON_BRANCH ?? null,
      branchId: process.env.NEON_BRANCH_ID ?? null,
      database: dbCheck.rows[0]?.db ?? null,
      schemaReady,
      stats,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        service: 'neon-function-hello',
        error: error instanceof Error ? error.message : 'Database query failed',
      },
      { status: 500 }
    );
  }
}
