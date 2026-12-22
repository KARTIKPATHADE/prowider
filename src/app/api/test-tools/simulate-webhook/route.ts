import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SUBSCRIPTION_PRICE_INR } from '@/lib/constants';
import { getDb } from '@/lib/db';
import { isAuthorizedTestToolsRequest, signWebhookPayload } from '@/lib/security';
import { createPendingSubscription, processPaymentWebhook } from '@/lib/subscription-service';

const simulateWebhookSchema = z.object({
  mode: z.enum(['success', 'failed', 'duplicate', 'invalid_signature']),
  providerId: z.coerce.number().int().min(1).max(8),
  eventId: z.string().trim().min(3).max(128).optional(),
  paymentId: z.string().trim().optional(),
  failureReason: z.string().trim().max(300).optional(),
});

export async function POST(request: Request) {
  if (!(await isAuthorizedTestToolsRequest(request))) {
    return NextResponse.json(
      {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Authentication required. Ordinary visitors cannot simulate payment webhooks.',
      },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = simulateWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid simulation input.' },
      { status: 400 }
    );
  }

  const { mode, providerId } = parsed.data;
  const db = getDb();

  let eventId = parsed.data.eventId;
  let paymentId = parsed.data.paymentId;

  if (mode === 'duplicate') {
    if (!eventId) {
      const latestValidEvent = await db.paymentEvent.findFirst({
        where: { signatureValid: true, eventId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { eventId: true, providerId: true, paymentId: true },
      });
      if (!latestValidEvent?.eventId) {
        return NextResponse.json(
          {
            ok: false,
            code: 'NO_PRIOR_EVENT',
            error:
              'No prior valid webhook event found to replay. Simulate a successful or failed payment first.',
          },
          { status: 400 }
        );
      }
      eventId = latestValidEvent.eventId;
      paymentId = latestValidEvent.paymentId ?? undefined;
    }
  } else {
    eventId = eventId ?? `evt_sim_${crypto.randomBytes(6).toString('hex')}`;
  }

  // Ensure a pending payment record exists for realistic success/failure simulation
  let pendingRecord: { id: string; gatewayOrderId: string } | null = null;
  if ((mode === 'success' || mode === 'failed') && !paymentId) {
    const existingPending = await db.subscriptionPayment.findFirst({
      where: { providerId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, gatewayOrderId: true },
    });
    if (existingPending) {
      pendingRecord = existingPending;
    } else {
      const created = await createPendingSubscription(providerId, 'Monthly Pro Plan (10 Leads)');
      if (created) {
        pendingRecord = { id: created.paymentId, gatewayOrderId: created.gatewayOrderId };
      }
    }
    paymentId = pendingRecord?.id;
  }

  const webhookPayload = {
    eventId,
    eventType: mode === 'failed' ? 'payment.failed' : 'payment.succeeded',
    providerId,
    ...(paymentId ? { paymentId } : {}),
    ...(pendingRecord?.gatewayOrderId ? { gatewayOrderId: pendingRecord.gatewayOrderId } : {}),
    amountInr: SUBSCRIPTION_PRICE_INR,
    ...(mode === 'failed'
      ? { failureReason: parsed.data.failureReason ?? 'Card declined (simulated payment failure)' }
      : {}),
  };

  const rawBody = JSON.stringify(webhookPayload);
  const signatureHeader =
    mode === 'invalid_signature'
      ? `sha256=${'0'.repeat(64)}`
      : signWebhookPayload(rawBody);

  const result = await processPaymentWebhook({ rawBody, signatureHeader });

  return NextResponse.json(
    {
      ok: true,
      simulationMode: mode,
      simulatedHttpStatus: result.httpStatus,
      signaturePreview: `${signatureHeader.slice(0, 18)}...`,
      webhookResponse: result.body,
    },
    { status: 200 }
  );
}
