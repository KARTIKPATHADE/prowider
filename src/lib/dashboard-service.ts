import type { Prisma } from '@/generated/prisma/client';
import { getDb } from './db';

export interface DashboardQueryParams {
  search?: string;
  serviceCode?: string;
  providerId?: number;
  page?: number;
  pageSize?: number;
}

export interface ProviderLeadItem {
  assignmentId: string;
  leadId: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: string;
  serviceName: string;
  description: string;
  attachmentKey: string | null;
  assignmentType: 'MANDATORY' | 'ROTATING';
  assignedAt: string;
  notificationStatus: 'PENDING' | 'SENT' | 'FAILED';
  notificationAttempts: number;
  notificationError: string | null;
}

export interface ProviderDashboardCard {
  id: number;
  code: string;
  name: string;
  email: string;
  isActive: boolean;
  subscriptionStatus: string;
  monthlyQuota: number;
  remainingQuota: number;
  cycleLeadsReceived: number;
  totalLeadsReceived: number;
  lastQuotaResetAt: string;
  servicesOffered: Array<{
    serviceId: number;
    code: string;
    name: string;
    role: 'MANDATORY' | 'ROTATING';
  }>;
  leads: ProviderLeadItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalMatchingLeads: number;
    totalPages: number;
  };
}

export async function getDashboardData(params: DashboardQueryParams = {}) {
  const db = getDb();
  const search = params.search?.trim() ?? '';
  const serviceCode =
    params.serviceCode && params.serviceCode !== 'ALL' ? params.serviceCode : undefined;
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(25, Math.max(1, params.pageSize ?? 5));

  const [providers, services, totalLeads, allocatedLeads, pendingLeads, failedNotifications, latestEvent] =
    await Promise.all([
      db.provider.findMany({
        where: params.providerId ? { id: params.providerId } : undefined,
        orderBy: { id: 'asc' },
        include: {
          rules: {
            include: { service: { select: { id: true, code: true, name: true } } },
            orderBy: { serviceId: 'asc' },
          },
        },
      }),
      db.service.findMany({
        orderBy: { id: 'asc' },
        include: {
          rules: {
            include: { provider: { select: { id: true, name: true } } },
            orderBy: [{ role: 'asc' }, { rotationOrder: 'asc' }],
          },
        },
      }),
      db.lead.count(),
      db.lead.count({ where: { status: 'ALLOCATED' } }),
      db.lead.count({ where: { status: 'PENDING_ALLOCATION' } }),
      db.notificationLog.count({ where: { status: 'FAILED' } }),
      db.realtimeEvent.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }),
    ]);

  const leadFilterWhere: Prisma.LeadWhereInput = {
    ...(serviceCode ? { service: { code: serviceCode } } : {}),
    ...(search
      ? {
          OR: [
            { customerName: { contains: search, mode: 'insensitive' } },
            { mobileNumber: { contains: search, mode: 'insensitive' } },
            { city: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const providerCards: ProviderDashboardCard[] = await Promise.all(
    providers.map(async (provider) => {
      const assignmentWhere: Prisma.LeadAssignmentWhereInput = {
        providerId: provider.id,
        ...(Object.keys(leadFilterWhere).length > 0 ? { lead: leadFilterWhere } : {}),
      };

      const [totalMatchingLeads, assignments] = await Promise.all([
        db.leadAssignment.count({ where: assignmentWhere }),
        db.leadAssignment.findMany({
          where: assignmentWhere,
          orderBy: { assignedAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            lead: true,
            service: { select: { code: true, name: true } },
            notification: {
              select: { status: true, attemptCount: true, lastError: true },
            },
          },
        }),
      ]);

      const totalPages = Math.max(1, Math.ceil(totalMatchingLeads / pageSize));

      return {
        id: provider.id,
        code: provider.code,
        name: provider.name,
        email: provider.email,
        isActive: provider.isActive,
        subscriptionStatus: provider.subscriptionStatus,
        monthlyQuota: provider.monthlyQuota,
        remainingQuota: provider.remainingQuota,
        cycleLeadsReceived: provider.cycleLeadsReceived,
        totalLeadsReceived: provider.totalLeadsReceived,
        lastQuotaResetAt: provider.lastQuotaResetAt.toISOString(),
        servicesOffered: provider.rules.map((r) => ({
          serviceId: r.service.id,
          code: r.service.code,
          name: r.service.name,
          role: r.role,
        })),
        leads: assignments.map((a) => ({
          assignmentId: a.id,
          leadId: a.leadId,
          customerName: a.lead.customerName,
          mobileNumber: a.lead.mobileNumber,
          city: a.lead.city,
          serviceCode: a.service.code,
          serviceName: a.service.name,
          description: a.lead.description,
          attachmentKey: a.lead.attachmentKey,
          assignmentType: a.assignmentType,
          assignedAt: a.assignedAt.toISOString(),
          notificationStatus: a.notification?.status ?? 'PENDING',
          notificationAttempts: a.notification?.attemptCount ?? 0,
          notificationError: a.notification?.lastError ?? null,
        })),
        pagination: {
          page,
          pageSize,
          totalMatchingLeads,
          totalPages,
        },
      };
    })
  );

  return {
    latestEventId: latestEvent?.id ?? 0,
    stats: {
      totalLeads,
      allocatedLeads,
      pendingLeads,
      failedNotifications,
    },
    services: services.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      rotationCursor: s.rotationCursor,
      mandatoryProviders: s.rules
        .filter((r) => r.role === 'MANDATORY')
        .map((r) => r.provider.name),
      rotatingProviders: s.rules
        .filter((r) => r.role === 'ROTATING')
        .map((r) => r.provider.name),
    })),
    providers: providerCards,
  };
}
