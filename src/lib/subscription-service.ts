import crypto from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { MONTHLY_LEAD_QUOTA, SUBSCRIPTION_PRICE_INR } from './constants';
import { getDb } from './db';
import { verifyWebhookSignature } from './security';
import { paymentWebhookSchema } from './validation';

export async function createPendingSubscription(providerId: number, planName: string) {
  const db = getDb();
  const provider = await db.provider.findUnique({
    where: { id: providerId },
    select: { id: true, name: true, subscriptionStatus: true, remainingQuota: true },
  });

  if (!provider) {
    return null;
  }

  const gatewayOrderId = `ord_${crypto.randomBytes(8).toString('hex')}`;
  const payment = await db.subscriptionPayment.create({
    data: {
      providerId: provider.id,
      amountInr: SUBSCRIPTION_PRICE_INR,
      currency: 'INR',
      planName,
      status: 'PENDING',
      gatewayOrderId,
    },
  });

  await db.realtimeEvent.create({
    data: {
      eventType: 'payment.updated',
      providerIds: [provider.id],
      summary: `Pending subscription order ${gatewayOrderId} created for ${provider.name} (awaiting webhook)`,
      payload: {
        paymentId: payment.id,
        gatewayOrderId: payment.gatewayOrderId,
        providerId: provider.id,
        status: payment.status,
      },
    },
  });

  return {
    paymentId: payment.id,
    gatewayOrderId: payment.gatewayOrderId,
    providerId: provider.id,
    providerName: provider.name,
    amountInr: payment.amountInr,
    currency: payment.currency,
    planName: payment.planName,
    status: payment.status,
    providerSubscriptionStatus: provider.subscriptionStatus,
    providerRemainingQuota: provider.remainingQuota,
  };
}

export type WebhookProcessingResponse = {
  httpStatus: number;
  body: {
    ok: boolean;
    rejected?: boolean;
    duplicate?: boolean;
    code: string;
    message: string;
    eventId?: string;
    providerId?: number;
    paymentId?: string;
    providerRemainingQuota?: number;
    providerSubscriptionStatus?: string;
  };
};

/**
 * Processes simulated payment gateway webhooks:
 * 1. Verifies HMAC-SHA256 signature using WEBHOOK_SECRET.
 * 2. Validates payload schema.
 * 3. Atomically deduplicates `eventId` via PostgreSQL `ON CONFLICT DO NOTHING` before mutating state.
 * 4. On payment.succeeded, activates provider subscription and resets remainingQuota to 10.
 * 5. On payment.failed, records failed payment history without granting quota.
 */
export async function processPaymentWebhook(params: {
  rawBody: string;
  signatureHeader: string | null;
}): Promise<WebhookProcessingResponse> {
  const db = getDb();

  let rawParsed: Record<string, unknown> | null = null;
  try {
    const json = JSON.parse(params.rawBody);
    if (json && typeof json === 'object' && !Array.isArray(json)) {
      rawParsed = json as Record<string, unknown>;
    }
  } catch {
    rawParsed = null;
  }

  const signatureValid = verifyWebhookSignature(params.rawBody, params.signatureHeader);
  if (!signatureValid) {
    const candidateProviderId =
      typeof rawParsed?.providerId === 'number' &&
      Number.isInteger(rawParsed.providerId) &&
      rawParsed.providerId >= 1 &&
      rawParsed.providerId <= 8
        ? rawParsed.providerId
        : null;

    await db.paymentEvent.create({
      data: {
        eventId: null,
        providerId: candidateProviderId,
        eventType:
          typeof rawParsed?.eventType === 'string'
            ? rawParsed.eventType
            : 'webhook.invalid_signature',
        signatureValid: false,
        processingResult: 'REJECTED_INVALID_SIGNATURE',
        payloadJson: (rawParsed ?? { rawLength: params.rawBody.length }) as Prisma.InputJsonValue,
      },
    });

    return {
      httpStatus: 401,
      body: {
        ok: false,
        rejected: true,
        code: 'INVALID_SIGNATURE',
        message: 'Invalid webhook signature. Request rejected.',
      },
    };
  }

  if (!rawParsed) {
    return {
      httpStatus: 400,
      body: {
        ok: false,
        rejected: true,
        code: 'INVALID_JSON',
        message: 'Webhook body must be valid JSON.',
      },
    };
  }

  const parsed = paymentWebhookSchema.safeParse(rawParsed);
  if (!parsed.success) {
    return {
      httpStatus: 400,
      body: {
        ok: false,
        rejected: true,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Invalid webhook payload.',
      },
    };
  }

  const payload = parsed.data;

  const outcome = await db.$transaction(
    async (tx) => {
      // Lock the provider row first
      const lockedProviders = await tx.$queryRaw<
        Array<{ id: number; name: string; subscriptionStatus: string; remainingQuota: number }>
      >`
        SELECT "id", "name", "subscriptionStatus", "remainingQuota"
        FROM "providers"
        WHERE "id" = ${payload.providerId}
        FOR UPDATE
      `;
      const provider = lockedProviders[0];
      if (!provider) {
        return {
          kind: 'NOT_FOUND' as const,
        };
      }

      // Find target payment record if provided, or latest pending payment for this provider
      const targetPayment = payload.paymentId
        ? await tx.subscriptionPayment.findUnique({ where: { id: payload.paymentId } })
        : payload.gatewayOrderId
          ? await tx.subscriptionPayment.findUnique({
              where: { gatewayOrderId: payload.gatewayOrderId },
            })
          : await tx.subscriptionPayment.findFirst({
              where: { providerId: provider.id, status: 'PENDING' },
              orderBy: { createdAt: 'desc' },
            });

      const processingResult =
        payload.eventType === 'payment.succeeded'
          ? 'ACTIVATED_AND_QUOTA_RESET'
          : 'RECORDED_PAYMENT_FAILURE';

      const eventRowId = crypto.randomUUID();

      // Atomic idempotency gate at PostgreSQL unique index level
      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "payment_events" (
          "id", "eventId", "paymentId", "providerId", "eventType", "signatureValid", "processingResult", "payloadJson", "createdAt"
        )
        VALUES (
          ${eventRowId},
          ${payload.eventId},
          ${targetPayment?.id ?? null},
          ${provider.id},
          ${payload.eventType},
          true,
          ${processingResult},
          ${JSON.stringify(payload)}::jsonb,
          NOW()
        )
        ON CONFLICT ("eventId") DO NOTHING
        RETURNING "id"
      `;

      if (inserted.length === 0) {
        return {
          kind: 'DUPLICATE' as const,
          providerName: provider.name,
          remainingQuota: provider.remainingQuota,
          subscriptionStatus: provider.subscriptionStatus,
        };
      }

      if (payload.eventType === 'payment.succeeded') {
        let paymentId = targetPayment?.id;
        if (targetPayment) {
          await tx.subscriptionPayment.update({
            where: { id: targetPayment.id },
            data: {
              status: 'SUCCEEDED',
              lastEventId: payload.eventId,
              failureReason: null,
              paidAt: new Date(),
            },
          });
        } else {
          const created = await tx.subscriptionPayment.create({
            data: {
              providerId: provider.id,
              amountInr: payload.amountInr ?? SUBSCRIPTION_PRICE_INR,
              currency: 'INR',
              planName: 'Monthly Pro Plan (10 Leads)',
              status: 'SUCCEEDED',
              gatewayOrderId: payload.gatewayOrderId ?? `ord_wh_${crypto.randomBytes(6).toString('hex')}`,
              lastEventId: payload.eventId,
              paidAt: new Date(),
            },
          });
          paymentId = created.id;
          await tx.paymentEvent.update({
            where: { id: eventRowId },
            data: { paymentId },
          });
        }

        const updatedProvider = await tx.provider.update({
          where: { id: provider.id },
          data: {
            isActive: true,
            subscriptionStatus: 'ACTIVE',
            monthlyQuota: MONTHLY_LEAD_QUOTA,
            remainingQuota: MONTHLY_LEAD_QUOTA,
            cycleLeadsReceived: 0,
            lastQuotaResetAt: new Date(),
          },
        });

        await tx.realtimeEvent.create({
          data: {
            eventType: 'provider.updated',
            providerIds: [provider.id],
            summary: `${provider.name} subscription activated and monthly quota reset to ${MONTHLY_LEAD_QUOTA}`,
            payload: {
              providerId: provider.id,
              paymentId,
              eventId: payload.eventId,
              remainingQuota: updatedProvider.remainingQuota,
              subscriptionStatus: updatedProvider.subscriptionStatus,
            },
          },
        });

        return {
          kind: 'SUCCEEDED' as const,
          paymentId,
          providerName: provider.name,
          remainingQuota: updatedProvider.remainingQuota,
          subscriptionStatus: updatedProvider.subscriptionStatus,
        };
      }

      // Failed payment path: record failure history without activating or resetting quota
      const failureReason =
        payload.failureReason ?? 'Payment declined by simulated gateway (insufficient funds)';
      let paymentId = targetPayment?.id;
      if (targetPayment) {
        await tx.subscriptionPayment.update({
          where: { id: targetPayment.id },
          data: {
            status: 'FAILED',
            lastEventId: payload.eventId,
            failureReason,
          },
        });
      } else {
        const created = await tx.subscriptionPayment.create({
          data: {
            providerId: provider.id,
            amountInr: payload.amountInr ?? SUBSCRIPTION_PRICE_INR,
            currency: 'INR',
            planName: 'Monthly Pro Plan (10 Leads)',
            status: 'FAILED',
            gatewayOrderId: payload.gatewayOrderId ?? `ord_wh_${crypto.randomBytes(6).toString('hex')}`,
            lastEventId: payload.eventId,
            failureReason,
          },
        });
        paymentId = created.id;
        await tx.paymentEvent.update({
          where: { id: eventRowId },
          data: { paymentId },
        });
      }

      await tx.realtimeEvent.create({
        data: {
          eventType: 'payment.updated',
          providerIds: [provider.id],
          summary: `Payment failed for ${provider.name}: ${failureReason}`,
          payload: {
            providerId: provider.id,
            paymentId,
            eventId: payload.eventId,
            failureReason,
          },
        },
      });

      return {
        kind: 'FAILED' as const,
        paymentId,
        providerName: provider.name,
        failureReason,
        remainingQuota: provider.remainingQuota,
        subscriptionStatus: provider.subscriptionStatus,
      };
    },
    { maxWait: 15_000, timeout: 25_000 }
  );

  if (outcome.kind === 'NOT_FOUND') {
    return {
      httpStatus: 404,
      body: {
        ok: false,
        rejected: true,
        code: 'PROVIDER_NOT_FOUND',
        message: `Provider #${payload.providerId} not found.`,
      },
    };
  }

  if (outcome.kind === 'DUPLICATE') {
    return {
      httpStatus: 409,
      body: {
        ok: false,
        rejected: true,
        duplicate: true,
        code: 'DUPLICATE_WEBHOOK_EVENT',
        message: `Duplicate webhook event "${payload.eventId}" rejected. Quota was not modified again.`,
        eventId: payload.eventId,
        providerId: payload.providerId,
        providerRemainingQuota: outcome.remainingQuota,
        providerSubscriptionStatus: outcome.subscriptionStatus,
      },
    };
  }

  if (outcome.kind === 'FAILED') {
    return {
      httpStatus: 200,
      body: {
        ok: true,
        code: 'PAYMENT_FAILED_RECORDED',
        message: `Payment failure recorded for ${outcome.providerName}. Subscription not activated and quota remains ${outcome.remainingQuota}.`,
        eventId: payload.eventId,
        providerId: payload.providerId,
        paymentId: outcome.paymentId,
        providerRemainingQuota: outcome.remainingQuota,
        providerSubscriptionStatus: outcome.subscriptionStatus,
      },
    };
  }

  return {
    httpStatus: 200,
    body: {
      ok: true,
      code: 'SUBSCRIPTION_ACTIVATED',
      message: `Webhook verified. ${outcome.providerName} subscription active and monthly quota reset to ${outcome.remainingQuota}.`,
      eventId: payload.eventId,
      providerId: payload.providerId,
      paymentId: outcome.paymentId,
      providerRemainingQuota: outcome.remainingQuota,
      providerSubscriptionStatus: outcome.subscriptionStatus,
    },
  };
}
