import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { isAuthorizedTestToolsRequest } from '@/lib/security';

const patchProviderSchema = z.object({
  isActive: z.boolean().optional(),
  remainingQuota: z.coerce.number().int().min(0).max(10).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthorizedTestToolsRequest(request))) {
    return NextResponse.json(
      { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const providerId = Number(id);
  if (!Number.isInteger(providerId) || providerId < 1 || providerId > 8) {
    return NextResponse.json({ ok: false, error: 'Invalid provider ID (1-8).' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = patchProviderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid update.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const updated = await db.$transaction(async (tx) => {
    const provider = await tx.provider.update({
      where: { id: providerId },
      data: {
        ...(parsed.data.isActive !== undefined
          ? {
              isActive: parsed.data.isActive,
              subscriptionStatus: parsed.data.isActive ? 'ACTIVE' : 'INACTIVE',
            }
          : {}),
        ...(parsed.data.remainingQuota !== undefined
          ? {
              remainingQuota: parsed.data.remainingQuota,
              cycleLeadsReceived: 10 - parsed.data.remainingQuota,
            }
          : {}),
      },
    });

    await tx.realtimeEvent.create({
      data: {
        eventType: 'provider.updated',
        providerIds: [provider.id],
        summary: `${provider.name} updated: ${provider.isActive ? 'Active' : 'Inactive'}, remaining quota ${provider.remainingQuota}`,
        payload: {
          providerId: provider.id,
          isActive: provider.isActive,
          remainingQuota: provider.remainingQuota,
        },
      },
    });

    return provider;
  });

  return NextResponse.json({
    ok: true,
    provider: {
      id: updated.id,
      name: updated.name,
      isActive: updated.isActive,
      subscriptionStatus: updated.subscriptionStatus,
      remainingQuota: updated.remainingQuota,
      monthlyQuota: updated.monthlyQuota,
    },
  });
}
