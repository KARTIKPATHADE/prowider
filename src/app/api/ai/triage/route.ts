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
  const discovery = await discoverGatewayModels();
  return NextResponse.json(
    {
      ok: true,
      mode: discovery.enabledCount > 0 ? 'neon-ai-gateway' : 'free-rule-classifier',
      totalCount: discovery.totalCount,
      enabledCount: discovery.enabledCount,
      models: discovery.models,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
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

  const result = await triageEnquiryWithAi(parsed.data);
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
