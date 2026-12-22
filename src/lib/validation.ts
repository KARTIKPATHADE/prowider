import { z } from 'zod';
import type { ServiceCode } from './constants';

const SERVICE_SYNONYMS: Record<string, ServiceCode> = {
  SERVICE_1: 'SERVICE_1',
  'SERVICE 1': 'SERVICE_1',
  'SERVICE-1': 'SERVICE_1',
  '1': 'SERVICE_1',
  SERVICE_2: 'SERVICE_2',
  'SERVICE 2': 'SERVICE_2',
  'SERVICE-2': 'SERVICE_2',
  '2': 'SERVICE_2',
  SERVICE_3: 'SERVICE_3',
  'SERVICE 3': 'SERVICE_3',
  'SERVICE-3': 'SERVICE_3',
  '3': 'SERVICE_3',
};

/**
 * Normalizes flexible service identifiers ("Service 1", "SERVICE_1", "1") into canonical ServiceCode.
 */
export function parseServiceCode(raw: unknown): ServiceCode | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return SERVICE_SYNONYMS[String(raw)] ?? null;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const key = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  return SERVICE_SYNONYMS[key] ?? null;
}

/**
 * Normalizes mobile numbers to canonical digits so formatting variants
 * (e.g. "999-999-9999", "+91 9999999999", "9999999999") hit the same uniqueness check.
 */
export function normalizeMobileNumber(raw: string): string {
  const trimmed = raw.trim();
  const hasPlusPrefix = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (hasPlusPrefix && digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export const enquiryInputSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, 'Customer name must be at least 2 characters.')
    .max(100, 'Customer name must be at most 100 characters.'),
  mobileNumber: z
    .string()
    .transform((value) => normalizeMobileNumber(value))
    .refine(
      (digits) => digits.length >= 10 && digits.length <= 15,
      'Mobile number must contain between 10 and 15 digits.'
    ),
  city: z
    .string()
    .trim()
    .min(2, 'City must be at least 2 characters.')
    .max(80, 'City must be at most 80 characters.'),
  serviceType: z
    .union([z.string(), z.number()])
    .transform((val) => parseServiceCode(val))
    .refine((val): val is ServiceCode => val !== null, {
      message: 'Please select a valid service (Service 1, Service 2, or Service 3).',
    }),
  description: z
    .string()
    .trim()
    .min(5, 'Description must be at least 5 characters.')
    .max(2000, 'Description must be at most 2000 characters.'),
  attachmentKey: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .regex(/^[a-zA-Z0-9._/-]+$/, 'Invalid attachment key format.')
    .optional(),
  // Optional test-only simulation flag; ignored unless authorized via test-tools auth
  simulateNotificationFailure: z.boolean().optional(),
  failProviderId: z.number().int().min(1).max(8).optional(),
});

export type ValidatedEnquiryInput = z.infer<typeof enquiryInputSchema>;

export const subscribeInputSchema = z.object({
  providerId: z.coerce.number().int().min(1).max(8),
  planName: z.string().trim().min(1).max(64).optional().default('Monthly Pro Plan (10 Leads)'),
});

export const paymentWebhookSchema = z.object({
  eventId: z.string().trim().min(3).max(128),
  eventType: z.enum(['payment.succeeded', 'payment.failed']),
  providerId: z.coerce.number().int().min(1).max(8),
  paymentId: z.string().trim().min(1).max(128).optional(),
  gatewayOrderId: z.string().trim().min(1).max(128).optional(),
  amountInr: z.coerce.number().int().positive().optional(),
  failureReason: z.string().trim().max(300).optional(),
});

export type ValidatedWebhookPayload = z.infer<typeof paymentWebhookSchema>;
