import { parseEnv } from '@neon/env';
import {
  createRealtime,
  rawSql,
  type RawSqlQuery,
  type RealtimeDirectServer,
} from '@neon/realtime/server';
import neonConfig from '../../neon';

export interface LiveProviderSummaryRow {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  subscriptionStatus: string;
  monthlyQuota: number;
  remainingQuota: number;
  cycleLeadsReceived: number;
  totalLeadsReceived: number;
}

export interface LiveRecentLeadRow {
  id: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceId: number;
  status: string;
  pendingReason: string | null;
  attachmentKey: string | null;
  createdAt: Date;
}

let cachedRealtime:
  | {
      url: string;
      dbName: string;
      server: RealtimeDirectServer<RawSqlQuery<unknown>>;
    }
  | undefined;

export function getRealtimeConfig() {
  const { postgres, realtime } = parseEnv(neonConfig, [
    'DATABASE_URL',
    'NEON_REALTIME_URL',
    'NEON_REALTIME_SECRET',
  ]);
  const parsedDb = new URL(postgres.databaseUrl);
  const dbName = parsedDb.pathname.replace(/^\//, '') || 'neondb';
  return {
    url: realtime.url,
    secret: realtime.secret,
    dbName,
  };
}

export function getNeonRealtimeServer() {
  if (!cachedRealtime) {
    const { url, secret, dbName } = getRealtimeConfig();
    const server = createRealtime({
      url,
      secret,
      db: dbName,
    });
    cachedRealtime = { url, dbName, server };
  }
  return cachedRealtime;
}

export function liveProvidersSummaryQuery() {
  return rawSql<LiveProviderSummaryRow>(
    `SELECT "id", "code", "name", "isActive", "subscriptionStatus", "monthlyQuota", "remainingQuota", "cycleLeadsReceived", "totalLeadsReceived" FROM "providers" ORDER BY "id" ASC`
  );
}

export function liveRecentLeadsQuery() {
  return rawSql<LiveRecentLeadRow>(
    `SELECT "id", "customerName", "mobileNumber", "city", "serviceId", "status", "pendingReason", "attachmentKey", "createdAt" FROM "leads" ORDER BY "createdAt" DESC LIMIT 20`
  );
}

export async function sealDashboardLiveQueries() {
  const { url, dbName, server } = getNeonRealtimeServer();
  const [sealedProviders, sealedLeads] = await Promise.all([
    server.seal({ query: liveProvidersSummaryQuery() }),
    server.seal({ query: liveRecentLeadsQuery() }),
  ]);

  return {
    url,
    dbName,
    sealedProviders,
    sealedLeads,
  };
}
