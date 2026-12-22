import type { AllocationRoleType } from './constants';

export interface AllocationServiceState {
  id: number;
  code: string;
  name: string;
  requiredProviders: number;
  rotationCursor: number;
}

export interface AllocationRuleState {
  providerId: number;
  role: AllocationRoleType;
  rotationOrder: number;
}

export interface AllocationProviderState {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  remainingQuota: number;
}

export interface PlannedAssignment {
  providerId: number;
  providerName: string;
  providerEmail: string;
  role: AllocationRoleType;
}

export type AllocationPlanResult =
  | {
      status: 'ALLOCATED';
      pendingReason: null;
      assignments: PlannedAssignment[];
      nextRotationCursor: number;
    }
  | {
      status: 'PENDING_ALLOCATION';
      pendingReason: string;
      assignments: [];
      nextRotationCursor: number;
    };

/**
 * Computes a deterministic, atomic lead allocation plan from locked service, rule, and provider states.
 * Guarantees:
 * - Mandatory providers must all be active and have remainingQuota > 0 (never silently bypassed).
 * - Exactly `service.requiredProviders` (3) distinct providers are assigned, or zero (no partial allocation).
 * - Remaining slots rotate fairly via persistent `rotationCursor` over eligible active providers.
 */
export function planLeadAllocation(
  service: AllocationServiceState,
  rules: readonly AllocationRuleState[],
  providers: readonly AllocationProviderState[]
): AllocationPlanResult {
  const providerMap = new Map<number, AllocationProviderState>();
  for (const provider of providers) {
    providerMap.set(provider.id, provider);
  }

  const mandatoryRules = rules
    .filter((r) => r.role === 'MANDATORY')
    .sort((a, b) => a.providerId - b.providerId);

  const rotatingRules = rules
    .filter((r) => r.role === 'ROTATING')
    .sort((a, b) => a.rotationOrder - b.rotationOrder || a.providerId - b.providerId);

  const selectedIds = new Set<number>();
  const assignments: PlannedAssignment[] = [];
  const blockedMandatoryReasons: string[] = [];

  for (const rule of mandatoryRules) {
    const provider = providerMap.get(rule.providerId);
    if (!provider) {
      blockedMandatoryReasons.push(`Mandatory provider #${rule.providerId} is not configured`);
      continue;
    }
    if (!provider.isActive) {
      blockedMandatoryReasons.push(`Mandatory provider ${provider.name} is inactive`);
      continue;
    }
    if (provider.remainingQuota <= 0) {
      blockedMandatoryReasons.push(
        `Mandatory provider ${provider.name} has exhausted monthly quota (0 remaining)`
      );
      continue;
    }
    if (!selectedIds.has(provider.id)) {
      selectedIds.add(provider.id);
      assignments.push({
        providerId: provider.id,
        providerName: provider.name,
        providerEmail: provider.email,
        role: 'MANDATORY',
      });
    }
  }

  if (blockedMandatoryReasons.length > 0) {
    return {
      status: 'PENDING_ALLOCATION',
      pendingReason: blockedMandatoryReasons.join('; '),
      assignments: [],
      nextRotationCursor: service.rotationCursor,
    };
  }

  const neededRotating = service.requiredProviders - assignments.length;
  if (neededRotating < 0) {
    return {
      status: 'PENDING_ALLOCATION',
      pendingReason: `Invalid rule configuration for ${service.name}: mandatory providers exceed required count (${service.requiredProviders})`,
      assignments: [],
      nextRotationCursor: service.rotationCursor,
    };
  }

  if (neededRotating === 0) {
    return {
      status: 'ALLOCATED',
      pendingReason: null,
      assignments,
      nextRotationCursor: service.rotationCursor,
    };
  }

  const poolSize = rotatingRules.length;
  if (poolSize === 0) {
    return {
      status: 'PENDING_ALLOCATION',
      pendingReason: `No rotating providers configured for ${service.name}`,
      assignments: [],
      nextRotationCursor: service.rotationCursor,
    };
  }

  const startCursor = ((service.rotationCursor % poolSize) + poolSize) % poolSize;
  let lastPickedIdx: number | null = null;

  for (let offset = 0; offset < poolSize; offset++) {
    const idx = (startCursor + offset) % poolSize;
    const rule = rotatingRules[idx];
    if (selectedIds.has(rule.providerId)) {
      continue;
    }
    const provider = providerMap.get(rule.providerId);
    if (!provider || !provider.isActive || provider.remainingQuota <= 0) {
      continue;
    }

    selectedIds.add(provider.id);
    assignments.push({
      providerId: provider.id,
      providerName: provider.name,
      providerEmail: provider.email,
      role: 'ROTATING',
    });
    lastPickedIdx = idx;

    if (assignments.length === service.requiredProviders) {
      break;
    }
  }

  if (assignments.length !== service.requiredProviders || lastPickedIdx === null) {
    const pickedRotatingCount = assignments.length - mandatoryRules.length;
    return {
      status: 'PENDING_ALLOCATION',
      pendingReason: `Insufficient eligible rotating providers for ${service.name}: needed ${neededRotating}, available ${pickedRotatingCount}`,
      assignments: [],
      nextRotationCursor: service.rotationCursor,
    };
  }

  return {
    status: 'ALLOCATED',
    pendingReason: null,
    assignments,
    nextRotationCursor: (lastPickedIdx + 1) % poolSize,
  };
}
