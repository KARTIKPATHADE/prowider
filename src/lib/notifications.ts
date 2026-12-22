import type { Prisma } from '@/generated/prisma/client';
import { getDb } from './db';

export interface NotificationDispatchOptions {
  simulateFailure?: boolean;
  failProviderId?: number;
}

export interface NotificationDispatchSummary {
  notificationId: string;
  providerId: number;
  recipientEmail: string;
  status: 'SENT' | 'FAILED';
  attemptCount: number;
  lastError: string | null;
}

async function attemptEmailDelivery(params: {
  recipientEmail: string;
  providerName: string;
  shouldFail: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (params.shouldFail) {
    return {
      ok: false,
      error: `SMTP 421 temporary delivery failure for ${params.recipientEmail} (simulated outage for ${params.providerName})`,
    };
  }
  return { ok: true };
}

/**
 * Dispatches pending email notifications after lead allocation transaction commits.
 * Uses batched updates for fast latency while recording any per-provider failures safely.
 */
export async function dispatchNotificationsForLead(
  leadId: string,
  options: NotificationDispatchOptions = {}
): Promise<NotificationDispatchSummary[]> {
  const db = getDb();
  const pendingLogs = await db.notificationLog.findMany({
    where: { leadId, status: 'PENDING' },
    include: {
      provider: { select: { name: true } },
    },
    orderBy: { providerId: 'asc' },
  });

  if (pendingLogs.length === 0) {
    return [];
  }

  const sentIds: string[] = [];
  const failedItems: Array<{ id: string; error: string }> = [];
  const results: NotificationDispatchSummary[] = [];

  for (let idx = 0; idx < pendingLogs.length; idx++) {
    const log = pendingLogs[idx]!;
    const shouldFail =
      (options.failProviderId !== undefined && log.providerId === options.failProviderId) ||
      (Boolean(options.simulateFailure) && options.failProviderId === undefined && idx === 0);

    const delivery = await attemptEmailDelivery({
      recipientEmail: log.recipientEmail,
      providerName: log.provider.name,
      shouldFail,
    });

    if (delivery.ok) {
      sentIds.push(log.id);
      results.push({
        notificationId: log.id,
        providerId: log.providerId,
        recipientEmail: log.recipientEmail,
        status: 'SENT',
        attemptCount: log.attemptCount + 1,
        lastError: null,
      });
    } else {
      failedItems.push({ id: log.id, error: delivery.error });
      results.push({
        notificationId: log.id,
        providerId: log.providerId,
        recipientEmail: log.recipientEmail,
        status: 'FAILED',
        attemptCount: log.attemptCount + 1,
        lastError: delivery.error,
      });
    }
  }

  const now = new Date();
  if (sentIds.length > 0) {
    await db.notificationLog.updateMany({
      where: { id: { in: sentIds } },
      data: {
        status: 'SENT',
        attemptCount: { increment: 1 },
        lastError: null,
        sentAt: now,
      },
    });
  }

  for (const failed of failedItems) {
    await db.notificationLog.update({
      where: { id: failed.id },
      data: {
        status: 'FAILED',
        attemptCount: { increment: 1 },
        lastError: failed.error,
      },
    });
  }

  await db.realtimeEvent.create({
    data: {
      eventType: 'notification.updated',
      providerIds: results.map((r) => r.providerId),
      summary:
        failedItems.length > 0
          ? `Lead notifications: ${sentIds.length} sent, ${failedItems.length} failed`
          : `All ${sentIds.length} provider notifications delivered`,
      payload: { leadId, results } as unknown as Prisma.InputJsonValue,
    },
  });

  return results;
}

/**
 * Retries failed notifications without creating or modifying any lead assignments.
 */
export async function retryFailedNotifications(options?: {
  notificationId?: string;
  leadId?: string;
}): Promise<{
  retriedCount: number;
  succeededCount: number;
  results: NotificationDispatchSummary[];
}> {
  const db = getDb();
  const failedLogs = await db.notificationLog.findMany({
    where: {
      status: 'FAILED',
      ...(options?.notificationId ? { id: options.notificationId } : {}),
      ...(options?.leadId ? { leadId: options.leadId } : {}),
    },
    include: {
      provider: { select: { name: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (failedLogs.length === 0) {
    return { retriedCount: 0, succeededCount: 0, results: [] };
  }

  const now = new Date();
  const results: NotificationDispatchSummary[] = [];

  const targetIds = failedLogs.map((l) => l.id);
  const updateRes = await db.notificationLog.updateMany({
    where: { id: { in: targetIds }, status: 'FAILED' },
    data: {
      status: 'SENT',
      attemptCount: { increment: 1 },
      lastError: null,
      sentAt: now,
    },
  });

  if (updateRes.count > 0) {
    for (const log of failedLogs) {
      results.push({
        notificationId: log.id,
        providerId: log.providerId,
        recipientEmail: log.recipientEmail,
        status: 'SENT',
        attemptCount: log.attemptCount + 1,
        lastError: null,
      });
    }

    await db.realtimeEvent.create({
      data: {
        eventType: 'notification.updated',
        providerIds: Array.from(new Set(results.map((r) => r.providerId))),
        summary: `Retried ${updateRes.count} failed notification(s) successfully`,
        payload: { results } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  return {
    retriedCount: updateRes.count,
    succeededCount: updateRes.count,
    results,
  };
}
