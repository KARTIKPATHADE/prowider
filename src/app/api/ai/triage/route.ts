import { connection, NextResponse } from 'next/server';
import { z } from 'zod';
import { discoverGatewayModels, triageEnquiryWithAi } from '@/lib/neon-ai';

const triageSchema = z.object({
  description: z.string().trim().min(5).max(2000),
  city: z.string().trim().max(80).optional(),
  modelId: z.string().trim().max(120).optional(),
});

export async function GET() {
  await connection();
  try {
    const discovery = await discoverGatewayModels();
    return NextResponse.json(
      {
        ok: true,
        baseUrl: discovery.baseUrl,
        totalCount: discovery.totalCount,
        enabledCount: discovery.enabledCount,
        unavailableReason: discovery.unavailableReason,
        recoveryUrl: discovery.recoveryUrl,
        models: discovery.models.slice(0, 20),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to query AI Gateway models.',
      },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = triageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid triage payload.' },
      { status: 400 }
    );
  }

  try {
    const result = await triageEnquiryWithAi(parsed.data);
    if (!result.ok) {
      return NextResponse.json(result, { status: result.httpStatus });
    }
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'AI Gateway triage failed.',
      },
      { status: 502 }
    );
  }
}
