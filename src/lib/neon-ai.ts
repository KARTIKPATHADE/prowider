import { parseEnv } from '@neon/env';
import { createNeon } from '@neon/ai-sdk-provider';
import { generateText } from 'ai';
import neonConfig from '../../neon';
import type { ServiceCode } from './constants';

export interface GatewayModelSummary {
  id: string;
  name: string;
  ownedBy: string;
  enabled: boolean;
  supportsChat: boolean;
  expirationDate: string | null;
  unavailableReason: string | null;
  recoveryUrl: string | null;
}

export interface GatewayModelsDiscovery {
  baseUrl: string;
  totalCount: number;
  enabledCount: number;
  models: GatewayModelSummary[];
  unavailableReason: string | null;
  recoveryUrl: string | null;
}

function getAiGatewayEnv() {
  const { aiGateway } = parseEnv(neonConfig, [
    'NEON_AI_GATEWAY_BASE_URL',
    'NEON_AI_GATEWAY_TOKEN',
  ]);
  return aiGateway;
}

/**
 * Discovers live servable models on the linked Neon branch from GET /v1/models.
 */
export async function discoverGatewayModels(): Promise<GatewayModelsDiscovery> {
  const { baseUrl, apiKey } = getAiGatewayEnv();
  const res = await fetch(`${baseUrl}/v1/models`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AI Gateway /v1/models failed (${res.status}): ${text.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    data?: Array<{
      id: string;
      name?: string;
      owned_by?: string;
      enabled?: boolean;
      expiration_date?: string | null;
      features?: {
        chat?: boolean;
        responses?: boolean;
      };
      unavailable_reason?: string | null;
      recovery_url?: string | null;
    }>;
  };

  const models: GatewayModelSummary[] = (json.data ?? []).map((m) => ({
    id: m.id,
    name: m.name ?? m.id,
    ownedBy: m.owned_by ?? 'unknown',
    enabled: Boolean(m.enabled),
    supportsChat: Boolean(m.features?.chat || m.features?.responses),
    expirationDate: m.expiration_date ?? null,
    unavailableReason: m.unavailable_reason ?? null,
    recoveryUrl: m.recovery_url ?? null,
  }));

  const enabledCount = models.filter((m) => m.enabled).length;
  const firstUnavailable = models.find((m) => !m.enabled && m.unavailableReason);

  return {
    baseUrl,
    totalCount: models.length,
    enabledCount,
    models,
    unavailableReason: firstUnavailable?.unavailableReason ?? null,
    recoveryUrl: firstUnavailable?.recoveryUrl ?? null,
  };
}

/**
 * Uses @neon/ai-sdk-provider + Vercel AI SDK to suggest a service tier and concise summary
 * for a customer's enquiry requirement. Surfaces credit/plan errors clearly when un-funded.
 */
export async function triageEnquiryWithAi(params: {
  description: string;
  city?: string;
  modelId?: string;
}): Promise<
  | {
      ok: true;
      modelId: string;
      suggestedService: ServiceCode;
      summary: string;
    }
  | {
      ok: false;
      httpStatus: number;
      code: string;
      message: string;
      recoveryUrl?: string | null;
    }
> {
  const { baseUrl, apiKey } = getAiGatewayEnv();
  const discovery = await discoverGatewayModels();

  const chosen =
    params.modelId ??
    discovery.models.find((m) => m.enabled && m.supportsChat && !m.expirationDate)?.id ??
    discovery.models.find((m) => m.enabled && m.supportsChat)?.id ??
    discovery.models.find((m) => m.supportsChat && !m.expirationDate)?.id ??
    discovery.models[0]?.id ??
    'gemma-3-12b';

  if (discovery.enabledCount === 0 && discovery.unavailableReason) {
    return {
      ok: false,
      httpStatus: 403,
      code: discovery.unavailableReason,
      message: `Neon AI Gateway is reachable at ${baseUrl}, but no models are enabled yet (${discovery.unavailableReason}). Add prepaid AI Gateway credits to enable model inference.`,
      recoveryUrl: discovery.recoveryUrl,
    };
  }

  try {
    const provider = createNeon({ baseURL: baseUrl, apiKey });
    const { text } = await generateText({
      model: provider(chosen as Parameters<typeof provider>[0]),
      prompt: [
        'Classify this customer enquiry into one of SERVICE_1, SERVICE_2, or SERVICE_3 and write a 1-sentence summary.',
        'Respond strictly as JSON: {"suggestedService":"SERVICE_1"|"SERVICE_2"|"SERVICE_3","summary":"..."}',
        `City: ${params.city ?? 'Unknown'}`,
        `Requirement: ${params.description}`,
      ].join('\n'),
    });

    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]) as {
        suggestedService?: string;
        summary?: string;
      };
      const svc: ServiceCode =
        parsed.suggestedService === 'SERVICE_2' || parsed.suggestedService === 'SERVICE_3'
          ? parsed.suggestedService
          : 'SERVICE_1';
      return {
        ok: true,
        modelId: chosen,
        suggestedService: svc,
        summary: parsed.summary ?? text.slice(0, 200),
      };
    }

    return {
      ok: true,
      modelId: chosen,
      suggestedService: 'SERVICE_1',
      summary: text.slice(0, 240),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      httpStatus: 502,
      code: 'AI_GATEWAY_REQUEST_FAILED',
      message,
      recoveryUrl: discovery.recoveryUrl,
    };
  }
}
