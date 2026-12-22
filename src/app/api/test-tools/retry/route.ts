import { NextResponse } from 'next/server';
import { z } from 'zod';
import { retryPendingAllocations } from '@/lib/lead-service';
import { retryFailedNotifications } from '@/lib/notifications';
import { isAuthorizedTestToolsRequest } from '@/lib/security';

const retrySchema = z.object({
  action: z.enum(['allocations', 'notifications', 'all']).default('all'),
  leadId: z.string().optional(),
  notificationId: z.string().optional(),
});

export async function POST(request: Request) {
  if (!(await isAuthorizedTestToolsRequest(request))) {
    return NextResponse.json(
      { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' },
      { status: 401 }
    );
  }

  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = retrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid retry options.' },
      { status: 400 }
    );
  }

  const { action, leadId, notificationId } = parsed.data;

  const allocationResult =
    action === 'allocations' || action === 'all' ? await retryPendingAllocations() : null;
  const notificationResult =
    action === 'notifications' || action === 'all'
      ? await retryFailedNotifications({ leadId, notificationId })
      : null;

  return NextResponse.json({
    ok: true,
    action,
    allocations: allocationResult,
    notifications: notificationResult,
  });
}
