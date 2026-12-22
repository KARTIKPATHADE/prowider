import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { isAuthorizedTestToolsRequest } from '@/lib/security';

interface CountRow {
  count: number;
}

export async function GET(request: Request) {
  if (!(await isAuthorizedTestToolsRequest(request))) {
    return NextResponse.json(
      {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Authentication required to access protected testing tools.',
      },
      { status: 401 }
    );
  }

  try {
    const db = getDb();

    const [
      providers,
      services,
      pendingLeads,
      failedNotifications,
      recentPayments,
      recentEvents,
      dupLeads,
      dupAssignments,
      quotaViolations,
      partialAllocations,
      pendingWithAssignments,
      missingNotifications,
    ] = await Promise.all([
      db.provider.findMany({
        orderBy: { id: 'asc' },
        include: {
          rules: {
            include: { service: { select: { code: true, name: true } } },
            orderBy: { serviceId: 'asc' },
          },
        },
      }),
      db.service.findMany({
        orderBy: { id: 'asc' },
      }),
      db.lead.findMany({
        where: { status: 'PENDING_ALLOCATION' },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { service: { select: { code: true, name: true } } },
      }),
      db.notificationLog.findMany({
        where: { status: 'FAILED' },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          provider: { select: { id: true, name: true } },
          lead: { select: { customerName: true, mobileNumber: true, service: { select: { name: true } } } },
        },
      }),
      db.subscriptionPayment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: { provider: { select: { id: true, name: true } } },
      }),
      db.paymentEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { provider: { select: { id: true, name: true } } },
      }),
      db.$queryRaw<CountRow[]>`
        SELECT COUNT(*)::int AS "count" FROM (
          SELECT "mobileNumber", "serviceId"
          FROM "leads"
          GROUP BY "mobileNumber", "serviceId"
          HAVING COUNT(*) > 1
        ) t
      `,
      db.$queryRaw<CountRow[]>`
        SELECT COUNT(*)::int AS "count" FROM (
          SELECT "leadId", "providerId"
          FROM "lead_assignments"
          GROUP BY "leadId", "providerId"
          HAVING COUNT(*) > 1
        ) t
      `,
      db.$queryRaw<CountRow[]>`
        SELECT COUNT(*)::int AS "count"
        FROM "providers"
        WHERE "remainingQuota" < 0
           OR "remainingQuota" > "monthlyQuota"
           OR "cycleLeadsReceived" > "monthlyQuota"
      `,
      db.$queryRaw<CountRow[]>`
        SELECT COUNT(*)::int AS "count"
        FROM "leads" l
        WHERE l."status" = 'ALLOCATED'
          AND (SELECT COUNT(*) FROM "lead_assignments" a WHERE a."leadId" = l."id") <> 3
      `,
      db.$queryRaw<CountRow[]>`
        SELECT COUNT(*)::int AS "count"
        FROM "leads" l
        WHERE l."status" = 'PENDING_ALLOCATION'
          AND EXISTS (SELECT 1 FROM "lead_assignments" a WHERE a."leadId" = l."id")
      `,
      db.$queryRaw<CountRow[]>`
        SELECT COUNT(*)::int AS "count"
        FROM "lead_assignments" a
        WHERE NOT EXISTS (
          SELECT 1 FROM "notification_logs" n WHERE n."leadAssignmentId" = a."id"
        )
      `,
    ]);

    const invariants = {
      duplicateMobileServiceCount: dupLeads[0]?.count ?? 0,
      duplicateLeadProviderCount: dupAssignments[0]?.count ?? 0,
      quotaViolationsCount: quotaViolations[0]?.count ?? 0,
      partialAllocationsCount: partialAllocations[0]?.count ?? 0,
      pendingWithAssignmentsCount: pendingWithAssignments[0]?.count ?? 0,
      missingNotificationsCount: missingNotifications[0]?.count ?? 0,
      allHealthy:
        (dupLeads[0]?.count ?? 0) === 0 &&
        (dupAssignments[0]?.count ?? 0) === 0 &&
        (quotaViolations[0]?.count ?? 0) === 0 &&
        (partialAllocations[0]?.count ?? 0) === 0 &&
        (pendingWithAssignments[0]?.count ?? 0) === 0 &&
        (missingNotifications[0]?.count ?? 0) === 0,
    };

    return NextResponse.json(
      {
        ok: true,
        providers: providers.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          email: p.email,
          isActive: p.isActive,
          subscriptionStatus: p.subscriptionStatus,
          monthlyQuota: p.monthlyQuota,
          remainingQuota: p.remainingQuota,
          cycleLeadsReceived: p.cycleLeadsReceived,
          totalLeadsReceived: p.totalLeadsReceived,
          servicesOffered: p.rules.map((r) => `${r.service.name} (${r.role})`),
        })),
        services: services.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          rotationCursor: s.rotationCursor,
          requiredProviders: s.requiredProviders,
        })),
        pendingLeads: pendingLeads.map((l) => ({
          id: l.id,
          customerName: l.customerName,
          mobileNumber: l.mobileNumber,
          city: l.city,
          serviceCode: l.service.code,
          serviceName: l.service.name,
          pendingReason: l.pendingReason,
          createdAt: l.createdAt.toISOString(),
        })),
        failedNotifications: failedNotifications.map((n) => ({
          id: n.id,
          leadId: n.leadId,
          providerId: n.providerId,
          providerName: n.provider.name,
          customerName: n.lead.customerName,
          serviceName: n.lead.service.name,
          recipientEmail: n.recipientEmail,
          attemptCount: n.attemptCount,
          lastError: n.lastError,
          createdAt: n.createdAt.toISOString(),
        })),
        recentPayments: recentPayments.map((p) => ({
          id: p.id,
          providerId: p.providerId,
          providerName: p.provider.name,
          gatewayOrderId: p.gatewayOrderId,
          amountInr: p.amountInr,
          status: p.status,
          lastEventId: p.lastEventId,
          failureReason: p.failureReason,
          paidAt: p.paidAt?.toISOString() ?? null,
          createdAt: p.createdAt.toISOString(),
        })),
        recentEvents: recentEvents.map((e) => ({
          id: e.id,
          eventId: e.eventId,
          providerId: e.providerId,
          providerName: e.provider?.name ?? null,
          eventType: e.eventType,
          signatureValid: e.signatureValid,
          processingResult: e.processingResult,
          createdAt: e.createdAt.toISOString(),
        })),
        invariants,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Test tools state error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to inspect test state.' }, { status: 500 });
  }
}
