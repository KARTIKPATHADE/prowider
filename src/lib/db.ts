import { PrismaPg } from '@prisma/adapter-pg';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import { PrismaClient } from '@/generated/prisma/client';

const globalForDb = globalThis as unknown as {
  __prowiderPool?: Pool;
  __prowiderPrisma?: PrismaClient;
};

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL_POOLED or DATABASE_URL environment variable is required.');
  }
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 45_000,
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
    globalForDb.__prowiderPrisma = new PrismaClient({ adapter });
  }
  return globalForDb.__prowiderPrisma;
}
