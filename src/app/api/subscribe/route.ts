import { NextResponse } from 'next/server';
import { createPendingSubscription } from '@/lib/subscription-service';
import { subscribeInputSchema } from '@/lib/validation';

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' },
      { status: 400 }
    );
  }

  const parsed = subscribeInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: parsed.error.issues[0]?.message ?? 'Invalid subscription request.',
      },
      { status: 400 }
    );
  }

  try {
    const payment = await createPendingSubscription(parsed.data.providerId, parsed.data.planName);
    if (!payment) {
      return NextResponse.json(
        { ok: false, code: 'PROVIDER_NOT_FOUND', error: 'Provider not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        message:
          'Pending subscription payment created. Subscription activates and quota resets to 10 only after a verified payment webhook.',
        payment,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Subscribe error:', error);
    return NextResponse.json(
      { ok: false, code: 'INTERNAL_ERROR', error: 'Failed to initiate subscription.' },
      { status: 500 }
    );
  }
}
