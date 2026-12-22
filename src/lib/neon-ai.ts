import { createNeon } from '@neon/ai-sdk-provider';
import { generateText } from 'ai';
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
  configured: boolean;
  baseUrl: string | null;
  totalCount: number;
  enabledCount: number;
  models: GatewayModelSummary[];
  unavailableReason: string | null;
  recoveryUrl: string | null;
}

function getOptionalAiGatewayEnv(): { baseUrl: string; apiKey: string } | null {
  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL?.trim();
  const apiKey = process.env.NEON_AI_GATEWAY_TOKEN?.trim();
  if (!baseUrl || !apiKey) {
    return null;
  }
  return { baseUrl, apiKey };
}

/**
 * Queries GET /v1/models when Neon AI Gateway credentials are present.
 * Returns an empty unconfigured state cleanly when running purely on Neon Free services.
 */
export async function discoverGatewayModels(): Promise<GatewayModelsDiscovery> {
  const env = getOptionalAiGatewayEnv();
  if (!env) {
    return {
      configured: false,
      baseUrl: null,
      totalCount: 0,
      enabledCount: 0,
      models: [],
      unavailableReason: null,
      recoveryUrl: null,
    };
  }

  try {
    const res = await fetch(`${env.baseUrl}/v1/models`, {
      headers: {
        Authorization: `Bearer ${env.apiKey}`,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return {
        configured: true,
        baseUrl: env.baseUrl,
        totalCount: 0,
        enabledCount: 0,
        models: [],
        unavailableReason: `http_${res.status}`,
        recoveryUrl: null,
      };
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
      configured: true,
      baseUrl: env.baseUrl,
      totalCount: models.length,
      enabledCount,
      models,
      unavailableReason: firstUnavailable?.unavailableReason ?? null,
      recoveryUrl: firstUnavailable?.recoveryUrl ?? null,
    };
  } catch {
    return {
      configured: true,
      baseUrl: env.baseUrl,
      totalCount: 0,
      enabledCount: 0,
      models: [],
      unavailableReason: 'unreachable',
      recoveryUrl: null,
    };
  }
}

/**
 * Zero-cost deterministic classifier for SERVICE_1, SERVICE_2, and SERVICE_3.
 */
export function classifyEnquiryLocally(params: {
  description: string;
  city?: string;
}): {
  suggestedService: ServiceCode;
  summary: string;
} {
  const lower = params.description.toLowerCase();
  const cityLabel = params.city?.trim() ? ` in ${params.city.trim()}` : '';

  if (
    /\b(service\s*3|enterprise|interstate|warehouse|industrial|multi[-\s]?team|full[-\s]?service|urgent|both)\b/.test(
      lower
    )
  ) {
    return {
      suggestedService: 'SERVICE_3',
      summary: `Recommended Service 3 (dual mandatory Providers 1 & 4 + 1 fair-rotation provider) for high-priority/complex requirement${cityLabel}.`,
    };
  }

  if (/\b(service\s*2|office|corporate|commercial|company|vehicle|car|bike|storage)\b/.test(lower)) {
    return {
      suggestedService: 'SERVICE_2',
      summary: `Recommended Service 2 (mandatory Provider 5 + 2 fair-rotation providers from 6–8) for commercial/specialized requirement${cityLabel}.`,
    };
  }

  return {
    suggestedService: 'SERVICE_1',
    summary: `Recommended Service 1 (mandatory Provider 1 + 2 fair-rotation providers from 2–4) for standard requirement${cityLabel}.`,
  };
}

/**
 * Uses Neon AI Gateway when enabled models exist; otherwise runs zero-cost local rule triage
 * so /api/ai/triage works reliably with HTTP 200 without paid credits.
 */
export async function triageEnquiryWithAi(params: {
  description: string;
  city?: string;
  modelId?: string;
}): Promise<{
  ok: true;
  mode: 'neon-ai-gateway' | 'free-rule-classifier';
  modelId: string;
  suggestedService: ServiceCode;
  summary: string;
}> {
  const env = getOptionalAiGatewayEnv();
  if (env) {
    const discovery = await discoverGatewayModels();
    const enabledChat =
      (params.modelId
        ? discovery.models.find((m) => m.id === params.modelId && m.enabled && m.supportsChat)?.id
        : undefined) ??
      discovery.models.find((m) => m.enabled && m.supportsChat && !m.expirationDate)?.id ??
      discovery.models.find((m) => m.enabled && m.supportsChat)?.id;

    if (enabledChat) {
      try {
        const provider = createNeon({ baseURL: env.baseUrl, apiKey: env.apiKey });
        const { text } = await generateText({
          model: provider(enabledChat as Parameters<typeof provider>[0]),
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
            mode: 'neon-ai-gateway',
            modelId: enabledChat,
            suggestedService: svc,
            summary: parsed.summary ?? text.slice(0, 200),
          };
        }

        return {
          ok: true,
          mode: 'neon-ai-gateway',
          modelId: enabledChat,
          suggestedService: 'SERVICE_1',
          summary: text.slice(0, 240),
        };
      } catch {
        // Fall through cleanly to zero-cost local classifier
      }
    }
  }

  const local = classifyEnquiryLocally(params);
  return {
    ok: true,
    mode: 'free-rule-classifier',
    modelId: 'local-rule-triage',
    suggestedService: local.suggestedService,
    summary: local.summary,
  };
}
