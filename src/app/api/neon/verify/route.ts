import crypto from 'node:crypto';
import type { LiveQuerySnapshot } from '@neon/realtime/client';
import { connection, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { triageEnquiryWithAi } from '@/lib/neon-ai';
import { invokeNeonHelloFunction } from '@/lib/neon-functions';
import {
  getNeonRealtimeServer,
  liveProvidersSummaryQuery,
  type LiveProviderSummaryRow,
} from '@/lib/neon-realtime';
import {
  deleteAttachment,
  downloadAttachmentBytes,
  getAttachmentPresignedUrl,
  uploadRequirementAttachment,
} from '@/lib/neon-storage';

async function runAllNeonChecks() {
  const results: Record<string, unknown> = {};

  // 1. Lakebase Postgres
  try {
    const db = getDb();
    const [dbInfo, providerCount, serviceCount] = await Promise.all([
      db.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS "db"`,
      db.provider.count(),
      db.service.count(),
    ]);
    results.postgres = {
      ok: true,
      database: dbInfo[0]?.db ?? null,
      providers: providerCount,
      services: serviceCount,
    };
  } catch (err) {
    results.postgres = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // 2. Neon Functions
  try {
    const fnRes = await invokeNeonHelloFunction();
    results.functions = fnRes;
  } catch (err) {
    results.functions = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // 3. Neon Object Storage (upload -> presign -> download -> delete)
  const probeText = `neon-storage-probe-${crypto.randomUUID()}`;
  let uploadedKey: string | null = null;
  try {
    const uploaded = await uploadRequirementAttachment({
      fileName: 'probe.txt',
      contentType: 'text/plain; charset=utf-8',
      body: probeText,
      prefix: 'healthchecks',
    });
    uploadedKey = uploaded.key;
    const presignedUrl = await getAttachmentPresignedUrl(uploadedKey, 300);
    const downloaded = await downloadAttachmentBytes(uploadedKey);
    const roundTripText = Buffer.from(downloaded.bytes).toString('utf8');
    const presignedRes = await fetch(presignedUrl);
    const presignedText = await presignedRes.text();
    await deleteAttachment(uploadedKey);
    uploadedKey = null;

    results.objectStorage = {
      ok: roundTripText === probeText && presignedRes.ok && presignedText === probeText,
      bucket: 'uploads',
      key: uploaded.key,
      roundTripMatched: roundTripText === probeText,
      presignedFetchStatus: presignedRes.status,
      presignedMatched: presignedText === probeText,
      cleanedUp: true,
    };
  } catch (err) {
    if (uploadedKey) {
      await deleteAttachment(uploadedKey).catch(() => {});
    }
    results.objectStorage = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // 4. Neon Realtime (seal + WebSocket live query subscription)
  try {
    const { url, dbName, server } = getNeonRealtimeServer();
    const sub = await server.subscribe(liveProvidersSummaryQuery());
    const snapshot = await new Promise<{ status: string; rowCount: number; error?: string }>(
      (resolve) => {
        const timer = setTimeout(() => {
          resolve({ status: 'timeout', rowCount: 0, error: 'Timed out waiting for live snapshot' });
        }, 8000);

        const unsub = sub.onChange((snap: LiveQuerySnapshot<LiveProviderSummaryRow>) => {
          if (snap.status === 'live' && snap.data !== undefined) {
            clearTimeout(timer);
            unsub();
            resolve({ status: snap.status, rowCount: snap.data.length });
          } else if (snap.status === 'error') {
            clearTimeout(timer);
            unsub();
            resolve({
              status: snap.status,
              rowCount: 0,
              error: snap.error?.message ?? 'Realtime subscription error',
            });
          }
        });
      }
    );
    sub.unsubscribe();

    results.realtime = {
      ok: snapshot.status === 'live' && snapshot.rowCount >= 8,
      url,
      dbName,
      ...snapshot,
    };
  } catch (err) {
    results.realtime = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // 5. Smart Enquiry Triage (uses Neon AI Gateway if funded, else free built-in rule classifier)
  try {
    const triage = await triageEnquiryWithAi({
      city: 'Pune',
      description: 'Need home shifting and packing for a 2BHK residence.',
    });
    results.triage = {
      ok: triage.ok,
      mode: triage.mode,
      modelId: triage.modelId,
      suggestedService: triage.suggestedService,
    };
  } catch (err) {
    results.triage = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  return results;
}

export async function GET() {
  await connection();
  const checks = await runAllNeonChecks();
  return NextResponse.json(
    {
      ok: true,
      timestamp: new Date().toISOString(),
      checks,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST() {
  const checks = await runAllNeonChecks();
  return NextResponse.json(
    {
      ok: true,
      timestamp: new Date().toISOString(),
      checks,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
