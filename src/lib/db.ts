import { parseEnv } from '@neon/env';
import { PrismaPg } from '@prisma/adapter-pg';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import neonConfig from '../../neon';
import { PrismaClient } from '@/generated/prisma/client';

const globalForDb = globalThis as unknown as {
  __prowiderPool?: Pool;
  __prowiderPrisma?: PrismaClient;
};

function resolvePooledDatabaseUrl(): string {
  const { postgres } = parseEnv(neonConfig, ['DATABASE_URL']);
  return postgres.databaseUrl.replace('sslmode=require', 'sslmode=verify-full');
}

function createPool(): Pool {
  const connectionString = resolvePooledDatabaseUrl();
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 45_000,
  });
  pool.on('error', (error: Error) => {
    console.error('Unexpected Postgres pool error:', error);
  });
  attachDatabasePool(pool);
  return pool;
}

export function getPool(): Pool {
  if (!globalForDb.__prowiderPool) {
    globalForDb.__prowiderPool = createPool();
  }
  return globalForDb.__prowiderPool;
}

export function getDb(): PrismaClient {
  if (!globalForDb.__prowiderPrisma) {
    const adapter = new PrismaPg(getPool());
    globalForDb.__prowiderPrisma = new PrismaClient({
      adapter,
      transactionOptions: {
        maxWait: 20_000,
        timeout: 30_000,
      },
    });
  }
  return globalForDb.__prowiderPrisma;
}
