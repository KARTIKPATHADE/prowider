import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';
import {
  MONTHLY_LEAD_QUOTA,
  PROVIDERS_CONFIG,
  SERVICES_CONFIG,
} from '../src/lib/constants';

config({ path: '.env.local' });
config();

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  // 1. Upsert the 3 services (preserving existing rotationCursor if already seeded)
  for (const svc of SERVICES_CONFIG) {
    await prisma.service.upsert({
      where: { id: svc.id },
      create: {
        id: svc.id,
        code: svc.code,
        name: svc.name,
        description: svc.description,
        requiredProviders: svc.requiredProviders,
        rotationCursor: 0,
      },
      update: {
        code: svc.code,
        name: svc.name,
        description: svc.description,
        requiredProviders: svc.requiredProviders,
      },
    });
  }

  // 2. Upsert the 8 providers (preserving live quotas if already seeded)
  for (const p of PROVIDERS_CONFIG) {
    await prisma.provider.upsert({
      where: { id: p.id },
      create: {
        id: p.id,
        code: p.code,
        name: p.name,
        email: p.email,
        isActive: true,
        subscriptionStatus: 'ACTIVE',
        monthlyQuota: MONTHLY_LEAD_QUOTA,
        remainingQuota: MONTHLY_LEAD_QUOTA,
        cycleLeadsReceived: 0,
        totalLeadsReceived: 0,
      },
      update: {
        code: p.code,
        name: p.name,
        email: p.email,
      },
    });
  }

  // 3. Upsert persistent Service -> Provider allocation rules in PostgreSQL
  for (const svc of SERVICES_CONFIG) {
    for (const providerId of svc.mandatoryProviderIds) {
      await prisma.serviceProviderRule.upsert({
        where: {
          serviceId_providerId: { serviceId: svc.id, providerId },
        },
        create: {
          serviceId: svc.id,
          providerId,
          role: 'MANDATORY',
          rotationOrder: 0,
        },
        update: {
          role: 'MANDATORY',
          rotationOrder: 0,
        },
      });
    }

    for (let idx = 0; idx < svc.rotatingProviderIds.length; idx++) {
      const providerId = svc.rotatingProviderIds[idx]!;
      await prisma.serviceProviderRule.upsert({
        where: {
          serviceId_providerId: { serviceId: svc.id, providerId },
        },
        create: {
          serviceId: svc.id,
          providerId,
          role: 'ROTATING',
          rotationOrder: idx,
        },
        update: {
          role: 'ROTATING',
          rotationOrder: idx,
        },
      });
    }
  }
}

async function main() {
  const rawUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL is required to run seed.');
  }
  const connectionString = rawUrl.replace('sslmode=require', 'sslmode=verify-full');
  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    await seedDatabase(prisma);
    console.log('Seeded 3 services, 8 providers, and allocation rules successfully.');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes('seed');

if (isDirectRun) {
  main().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
