import { Prisma } from '@/generated/prisma/client';
import {
  planLeadAllocation,
  type AllocationProviderState,
  type AllocationRuleState,
  type AllocationServiceState,
} from './allocation-engine';
import { getDb } from './db';
import {
  dispatchNotificationsForLead,
  type NotificationDispatchOptions,
  type NotificationDispatchSummary,
} from './notifications';
import type { ValidatedEnquiryInput } from './validation';

export class DuplicateEnquiryError extends Error {
  constructor(mobileNumber: string, serviceName: string) {
    super(
      `An enquiry with mobile number ${mobileNumber} has already been submitted for ${serviceName}.`
    );
    this.name = 'DuplicateEnquiryError';
  }
}

export class ServiceNotFoundError extends Error {
  constructor(serviceCode: string) {
    super(`Service "${serviceCode}" was not found in the database.`);
    this.name = 'ServiceNotFoundError';
  }
}

interface LockedServiceRow {
  id: number;
  code: string;
  name: string;
  requiredProviders: number;
  rotationCursor: number;
}

interface LockedProviderRow {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  remainingQuota: number;
}

function isUniqueConstraintError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return err.code === 'P2002';
  }
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === '23505'
  );
}

function isTransientConflictError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return text.includes('40P01') || text.includes('40001') || text.includes('deadlock detected');
}

/**
 * Acquires row locks in strict canonical order BEFORE any foreign-key inserts:
 *   1. Service row (FOR UPDATE) -> prevents FOR KEY SHARE -> FOR UPDATE lock-upgrade deadlocks
 *   2. Candidate Provider rows (ORDER BY id ASC FOR UPDATE) -> prevents cross-service deadlocks
 * Then inserts/updates Lead, quotas, assignments, and notification logs in batched SQL queries.
 */
async function executeAllocationLocked(
  tx: Prisma.TransactionClient,
  params: {
    serviceId: number;
    rules: AllocationRuleState[];
    candidateIds: number[];
    existingLeadId?: string;
    createLeadInput?: ValidatedEnquiryInput;
  }
): Promise<{
  lead: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    description: string;
    attachmentKey: string | null;
    createdAt: Date;
  };
  serviceCode: string;
  serviceName: string;
  status: 'ALLOCATED' | 'PENDING_ALLOCATION';
  pendingReason: string | null;
  assignedProviders: Array<{ id: number; name: string; role: 'MANDATORY' | 'ROTATING' }>;
  nextRotationCursor: number;
}> {
  // 1. Lock target service row FIRST
  const lockedServices = await tx.$queryRaw<LockedServiceRow[]>`
    SELECT "id", "code", "name", "requiredProviders", "rotationCursor"
    FROM "services"
    WHERE "id" = ${params.serviceId}
    FOR UPDATE
  `;

  const lockedService = lockedServices[0];
  if (!lockedService) {
    throw new ServiceNotFoundError(String(params.serviceId));
  }

  // 2. Lock all candidate provider rows in deterministic ascending ID order
  const lockedProviders: LockedProviderRow[] =
    params.candidateIds.length > 0
      ? await tx.$queryRaw<LockedProviderRow[]>`
          SELECT "id", "name", "email", "isActive", "remainingQuota"
          FROM "providers"
          WHERE "id" IN (${Prisma.join(params.candidateIds)})
          ORDER BY "id" ASC
          FOR UPDATE
        `
      : [];

  // 3. Compute allocation plan BEFORE or alongside lead persistence
  const plan = planLeadAllocation(
    {
      id: lockedService.id,
      code: lockedService.code,
      name: lockedService.name,
      requiredProviders: lockedService.requiredProviders,
      rotationCursor: lockedService.rotationCursor,
    } satisfies AllocationServiceState,
    params.rules,
    lockedProviders satisfies AllocationProviderState[]
  );

  // 4. Create or lock existing Lead row AFTER service/provider locks are held
  let leadRow: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    description: string;
    attachmentKey: string | null;
    createdAt: Date;
  };

  if (params.createLeadInput) {
    leadRow = await tx.lead.create({
      data: {
        customerName: params.createLeadInput.customerName,
        mobileNumber: params.createLeadInput.mobileNumber,
        city: params.createLeadInput.city,
        serviceId: lockedService.id,
        description: params.createLeadInput.description,
        attachmentKey: params.createLeadInput.attachmentKey ?? null,
        status: plan.status,
        pendingReason: plan.pendingReason,
        allocatedAt: plan.status === 'ALLOCATED' ? new Date() : null,
      },
      select: {
        id: true,
        customerName: true,
        mobileNumber: true,
        city: true,
        description: true,
        attachmentKey: true,
        createdAt: true,
      },
    });
  } else if (params.existingLeadId) {
    leadRow = await tx.lead.update({
      where: { id: params.existingLeadId },
      data: {
        status: plan.status,
        pendingReason: plan.pendingReason,
        allocatedAt: plan.status === 'ALLOCATED' ? new Date() : null,
      },
      select: {
        id: true,
        customerName: true,
        mobileNumber: true,
        city: true,
        description: true,
        attachmentKey: true,
        createdAt: true,
      },
    });
  } else {
    throw new Error('Either createLeadInput or existingLeadId must be supplied.');
  }

  if (plan.status === 'PENDING_ALLOCATION') {
    await tx.realtimeEvent.create({
      data: {
        eventType: 'lead.pending',
        providerIds: [],
        summary: `${lockedService.name} enquiry from ${leadRow.customerName} marked pending: ${plan.pendingReason}`,
        payload: {
          leadId: leadRow.id,
          serviceCode: lockedService.code,
          pendingReason: plan.pendingReason,
        },
      },
    });

    return {
      lead: leadRow,
      serviceCode: lockedService.code,
      serviceName: lockedService.name,
      status: 'PENDING_ALLOCATION',
      pendingReason: plan.pendingReason,
      assignedProviders: [],
      nextRotationCursor: lockedService.rotationCursor,
    };
  }

  // 5. Batch-update all 3 provider quotas in 1 SQL round-trip
  const sortedAssignments = [...plan.assignments].sort((a, b) => a.providerId - b.providerId);
  const providerIds = sortedAssignments.map((a) => a.providerId);

  const decrementedRows = await tx.$queryRaw<Array<{ id: number }>>`
    UPDATE "providers"
    SET "remainingQuota" = "remainingQuota" - 1,
        "cycleLeadsReceived" = "cycleLeadsReceived" + 1,
        "totalLeadsReceived" = "totalLeadsReceived" + 1,
        "updatedAt" = NOW()
    WHERE "id" IN (${Prisma.join(providerIds)})
      AND "isActive" = true
      AND "remainingQuota" > 0
    RETURNING "id"
  `;

  if (decrementedRows.length !== sortedAssignments.length) {
    throw new Error(
      `Atomic quota guard expected ${sortedAssignments.length} updates, got ${decrementedRows.length}.`
    );
  }

  // 6. Batch-create all 3 LeadAssignments & 3 NotificationLogs, update cursor, and record RealtimeEvent
  await tx.service.update({
    where: { id: lockedService.id },
    data: { rotationCursor: plan.nextRotationCursor },
  });

  const createdAssignments = await tx.leadAssignment.createManyAndReturn({
    data: sortedAssignments.map((item) => ({
      leadId: leadRow.id,
      providerId: item.providerId,
      serviceId: lockedService.id,
      assignmentType: item.role,
    })),
    select: { id: true, providerId: true },
  });

  const emailByProviderId = new Map(
    sortedAssignments.map((a) => [a.providerId, a.providerEmail])
  );

  await tx.notificationLog.createMany({
    data: createdAssignments.map((assignment) => ({
      leadAssignmentId: assignment.id,
      leadId: leadRow.id,
      providerId: assignment.providerId,
      channel: 'EMAIL',
      recipientEmail: emailByProviderId.get(assignment.providerId) ?? '',
      status: 'PENDING',
    })),
  });

  await tx.realtimeEvent.create({
    data: {
      eventType: 'lead.allocated',
      providerIds,
      summary: `${lockedService.name} enquiry from ${leadRow.customerName} (${leadRow.city}) assigned to ${plan.assignments.map((a) => a.providerName).join(', ')}`,
      payload: {
        leadId: leadRow.id,
        serviceCode: lockedService.code,
        customerName: leadRow.customerName,
        assignedProviders: plan.assignments.map((a) => ({
          id: a.providerId,
          name: a.providerName,
          role: a.role,
        })),
      },
    },
  });

  return {
    lead: leadRow,
    serviceCode: lockedService.code,
    serviceName: lockedService.name,
    status: 'ALLOCATED',
    pendingReason: null,
    assignedProviders: plan.assignments.map((a) => ({
      id: a.providerId,
      name: a.providerName,
      role: a.role,
    })),
    nextRotationCursor: plan.nextRotationCursor,
  };
}

export interface SubmitEnquiryResult {
  lead: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceCode: string;
    serviceName: string;
    description: string;
    attachmentKey: string | null;
    status: 'ALLOCATED' | 'PENDING_ALLOCATION';
    pendingReason: string | null;
    createdAt: string;
  };
  assignedProviders: Array<{ id: number; name: string; role: 'MANDATORY' | 'ROTATING' }>;
  notifications: NotificationDispatchSummary[];
}

/**
 * Validates and persists a customer enquiry, enforces database-level duplicate mobile+service protection,
 * and atomically executes lead distribution inside a PostgreSQL transaction.
 */
export async function submitEnquiryAndAllocate(
  input: ValidatedEnquiryInput,
  notificationOptions: NotificationDispatchOptions = {}
): Promise<SubmitEnquiryResult> {
  const db = getDb();
  const service = await db.service.findUnique({
    where: { code: input.serviceType },
    include: {
      rules: {
        orderBy: [{ role: 'asc' }, { rotationOrder: 'asc' }, { providerId: 'asc' }],
      },
    },
  });

  if (!service) {
    throw new ServiceNotFoundError(input.serviceType);
  }

  const ruleStates: AllocationRuleState[] = service.rules.map((r) => ({
    providerId: r.providerId,
    role: r.role,
    rotationOrder: r.rotationOrder,
  }));
  const candidateIds = Array.from(new Set(ruleStates.map((r) => r.providerId))).sort(
    (a, b) => a - b
  );

  let txResult: Awaited<ReturnType<typeof executeAllocationLocked>> | null = null;
  const maxAttempts = 4;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      txResult = await db.$transaction(
        (tx) =>
          executeAllocationLocked(tx, {
            serviceId: service.id,
            rules: ruleStates,
            candidateIds,
            createLeadInput: input,
          }),
        {
          maxWait: 45_000,
          timeout: 45_000,
        }
      );
      break;
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new DuplicateEnquiryError(input.mobileNumber, service.name);
      }
      if (isTransientConflictError(err) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 30 * attempt + Math.floor(Math.random() * 40)));
        continue;
      }
      throw err;
    }
  }

  if (!txResult) {
    throw new Error('Allocation transaction did not complete.');
  }

  const notifications =
    txResult.status === 'ALLOCATED'
      ? await dispatchNotificationsForLead(txResult.lead.id, notificationOptions)
      : [];

  return {
    lead: {
      id: txResult.lead.id,
      customerName: txResult.lead.customerName,
      mobileNumber: txResult.lead.mobileNumber,
      city: txResult.lead.city,
      serviceCode: txResult.serviceCode,
      serviceName: txResult.serviceName,
      description: txResult.lead.description,
      attachmentKey: txResult.lead.attachmentKey,
      status: txResult.status,
      pendingReason: txResult.pendingReason,
      createdAt: txResult.lead.createdAt.toISOString(),
    },
    assignedProviders: txResult.assignedProviders,
    notifications,
  };
}

/**
 * Retries all leads currently in PENDING_ALLOCATION status in FIFO order.
 * Safe against concurrent retry requests due to row-level locking on leads + services + providers.
 */
export async function retryPendingAllocations(): Promise<{
  checkedCount: number;
  allocatedCount: number;
  stillPendingCount: number;
  outcomes: Array<{
    leadId: string;
    customerName: string;
    status: 'ALLOCATED' | 'PENDING_ALLOCATION';
    pendingReason: string | null;
    assignedProviders: Array<{ id: number; name: string; role: 'MANDATORY' | 'ROTATING' }>;
  }>;
}> {
  const db = getDb();
  const [pendingLeads, services] = await Promise.all([
    db.lead.findMany({
      where: { status: 'PENDING_ALLOCATION' },
      orderBy: { createdAt: 'asc' },
    }),
    db.service.findMany({
      include: {
        rules: {
          orderBy: [{ role: 'asc' }, { rotationOrder: 'asc' }, { providerId: 'asc' }],
        },
      },
    }),
  ]);

  const serviceRulesById = new Map(
    services.map((s) => [
      s.id,
      {
        rules: s.rules.map((r) => ({
          providerId: r.providerId,
          role: r.role,
          rotationOrder: r.rotationOrder,
        })),
        candidateIds: Array.from(new Set(s.rules.map((r) => r.providerId))).sort((a, b) => a - b),
      },
    ])
  );

  const outcomes: Array<{
    leadId: string;
    customerName: string;
    status: 'ALLOCATED' | 'PENDING_ALLOCATION';
    pendingReason: string | null;
    assignedProviders: Array<{ id: number; name: string; role: 'MANDATORY' | 'ROTATING' }>;
  }> = [];

  for (const candidate of pendingLeads) {
    const svcConfig = serviceRulesById.get(candidate.serviceId);
    if (!svcConfig) continue;

    const outcome = await db.$transaction(
      async (tx) => {
        const lockedLeadRows = await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT "id", "status"
          FROM "leads"
          WHERE "id" = ${candidate.id}
          FOR UPDATE
        `;
        const lockedLead = lockedLeadRows[0];
        if (!lockedLead || lockedLead.status !== 'PENDING_ALLOCATION') {
          return null;
        }

        return executeAllocationLocked(tx, {
          serviceId: candidate.serviceId,
          rules: svcConfig.rules,
          candidateIds: svcConfig.candidateIds,
          existingLeadId: candidate.id,
        });
      },
      { maxWait: 45_000, timeout: 45_000 }
    );

    if (!outcome) {
      continue;
    }

    if (outcome.status === 'ALLOCATED') {
      await dispatchNotificationsForLead(candidate.id);
    }

    outcomes.push({
      leadId: candidate.id,
      customerName: candidate.customerName,
      status: outcome.status,
      pendingReason: outcome.pendingReason,
      assignedProviders: outcome.assignedProviders,
    });
  }

  const allocatedCount = outcomes.filter((o) => o.status === 'ALLOCATED').length;
  return {
    checkedCount: outcomes.length,
    allocatedCount,
    stillPendingCount: outcomes.length - allocatedCount,
    outcomes,
  };
}
