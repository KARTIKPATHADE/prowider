import { NextResponse } from 'next/server';
import { processPaymentWebhook } from '@/lib/subscription-service';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signatureHeader = request.headers.get('x-webhook-signature');

    const result = await processPaymentWebhook({
      rawBody,
      signatureHeader,
    });

    return NextResponse.json(result.body, { status: result.httpStatus });
  } catch (error) {
    console.error('Webhook processing error:', error);
    return NextResponse.json(
      {
        ok: false,
        rejected: true,
        code: 'INTERNAL_ERROR',
        message: 'Failed to process payment webhook.',
      },
      { status: 500 }
    );
  }
}
