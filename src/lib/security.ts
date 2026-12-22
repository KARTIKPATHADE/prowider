import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { TEST_TOOLS_COOKIE_NAME } from './constants';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function getWebhookSecret(): string {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('WEBHOOK_SECRET environment variable is missing or too short.');
  }
  return secret;
}

export function getTestToolsSecret(): string {
  const secret = process.env.TEST_TOOLS_SECRET;
  if (!secret || secret.length < 8) {
    throw new Error('TEST_TOOLS_SECRET environment variable is missing or too short.');
  }
  return secret;
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function safeEqualStrings(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

export function signWebhookPayload(rawBody: string, secret = getWebhookSecret()): string {
  const digest = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret = getWebhookSecret()
): boolean {
  if (!signatureHeader) {
    return false;
  }
  const normalizedHeader = signatureHeader.trim();
  const providedHex = normalizedHeader.startsWith('sha256=')
    ? normalizedHeader.slice('sha256='.length)
    : normalizedHeader;

  if (!/^[a-f0-9]{64}$/i.test(providedHex)) {
    return false;
  }

  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(providedHex.toLowerCase(), 'hex'),
    Buffer.from(expectedHex, 'hex')
  );
}

export function createTestToolsSessionToken(secret = getTestToolsSecret()): string {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${expiresAt}.${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  return `${payload}.${sig}`;
}

export function verifyTestToolsSessionToken(
  token: string | undefined | null,
  secret = getTestToolsSecret()
): boolean {
  if (!token) {
    return false;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return false;
  }
  const [expiresAtStr, nonce, providedSig] = parts;
  if (!expiresAtStr || !nonce || !providedSig || !/^[a-f0-9]{64}$/i.test(providedSig)) {
    return false;
  }
  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return false;
  }
  const payload = `${expiresAtStr}.${nonce}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(providedSig.toLowerCase(), 'hex'),
    Buffer.from(expectedSig, 'hex')
  );
}

export function verifyTestToolsKey(candidate: string): boolean {
  const secret = getTestToolsSecret();
  return safeEqualStrings(candidate.trim(), secret);
}

/**
 * Checks whether the incoming request is authenticated for protected test/admin endpoints.
 * Accepts either a valid HttpOnly signed session cookie OR an explicit key header.
 */
export async function isAuthorizedTestToolsRequest(request: Request): Promise<boolean> {
  try {
    const secret = getTestToolsSecret();

    const headerKey = request.headers.get('x-test-tools-key');
    if (headerKey && safeEqualStrings(headerKey.trim(), secret)) {
      return true;
    }

    const authHeader = request.headers.get('authorization');
    if (authHeader?.toLowerCase().startsWith('bearer ')) {
      const bearer = authHeader.slice(7).trim();
      if (bearer && safeEqualStrings(bearer, secret)) {
        return true;
      }
    }

    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(TEST_TOOLS_COOKIE_NAME)?.value;
    return verifyTestToolsSessionToken(sessionCookie, secret);
  } catch {
    return false;
  }
}
