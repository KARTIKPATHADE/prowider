import { connection, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  DuplicateEnquiryError,
  ServiceNotFoundError,
  submitEnquiryAndAllocate,
} from '@/lib/lead-service';
import { isAuthorizedTestToolsRequest } from '@/lib/security';
import { enquiryInputSchema } from '@/lib/validation';

export async function GET() {
  await connection();
  try {
    const db = getDb();
    const recentLeads = await db.lead.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        service: { select: { code: true, name: true } },
        assignments: {
          include: { provider: { select: { id: true, name: true } } },
          orderBy: { providerId: 'asc' },
        },
      },
    });

    return NextResponse.json(
      {
        ok: true,
        leads: recentLeads.map((l) => ({
          id: l.id,
          customerName: l.customerName,
          mobileNumber: l.mobileNumber,
          city: l.city,
          serviceCode: l.service.code,
          serviceName: l.service.name,
          description: l.description,
          status: l.status,
          pendingReason: l.pendingReason,
          assignedProviders: l.assignments.map((a) => ({
            id: a.provider.id,
            name: a.provider.name,
            role: a.assignmentType,
          })),
          createdAt: l.createdAt.toISOString(),
        })),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'Failed to load enquiries' },
      { status: 500 }
    );
  }
}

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

  const parsed = enquiryInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return NextResponse.json(
      {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: parsed.error.issues[0]?.message ?? 'Invalid enquiry details.',
        fieldErrors,
      },
      { status: 400 }
    );
  }

  const isAuthorizedTestCaller = await isAuthorizedTestToolsRequest(request);
  const notificationOptions = isAuthorizedTestCaller
    ? {
        simulateFailure: parsed.data.simulateNotificationFailure,
        failProviderId: parsed.data.failProviderId,
      }
    : {};

  try {
    const result = await submitEnquiryAndAllocate(parsed.data, notificationOptions);
    return NextResponse.json(
      {
        ok: true,
        ...result,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof DuplicateEnquiryError) {
      return NextResponse.json(
        { ok: false, code: 'DUPLICATE_ENQUIRY', error: error.message },
        { status: 409 }
      );
    }
    if (error instanceof ServiceNotFoundError) {
      return NextResponse.json(
        { ok: false, code: 'SERVICE_NOT_FOUND', error: error.message },
        { status: 404 }
      );
    }
    console.error('Enquiry submission failed:', error);
    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Unable to process enquiry at this moment. Please try again.',
      },
      { status: 500 }
    );
  }
}
