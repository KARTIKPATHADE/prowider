import { NextResponse } from 'next/server';
import { MONTHLY_LEAD_QUOTA } from '@/lib/constants';
import { getDb } from '@/lib/db';
import { isAuthorizedTestToolsRequest } from '@/lib/security';

export async function POST(request: Request) {
  if (!(await isAuthorizedTestToolsRequest(request))) {
    return NextResponse.json(
      { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' },
      { status: 401 }
    );
  }

  const db = getDb();

  await db.$transaction(async (tx) => {
    await tx.notificationLog.deleteMany({});
    await tx.leadAssignment.deleteMany({});
    await tx.lead.deleteMany({});
    await tx.paymentEvent.deleteMany({});
    await tx.subscriptionPayment.deleteMany({});
    await tx.realtimeEvent.deleteMany({});

    await tx.service.updateMany({
      data: { rotationCursor: 0 },
    });

    await tx.provider.updateMany({
      data: {
        isActive: true,
        subscriptionStatus: 'ACTIVE',
        monthlyQuota: MONTHLY_LEAD_QUOTA,
        remainingQuota: MONTHLY_LEAD_QUOTA,
        cycleLeadsReceived: 0,
        totalLeadsReceived: 0,
        lastQuotaResetAt: new Date(),
      },
    });

    await tx.realtimeEvent.create({
      data: {
        eventType: 'provider.updated',
        providerIds: [1, 2, 3, 4, 5, 6, 7, 8],
        summary: 'Test environment reset: all 8 providers restored to active with quota 10.',
        payload: { reset: true },
      },
    });
  });

  return NextResponse.json({
    ok: true,
    message:
      'All leads, assignments, notifications, and payment history cleared. All 8 providers reset to Active with quota 10.',
  });
}
