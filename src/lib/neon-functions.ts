import { functionBaseUrl, parseEnv } from '@neon/env';
import neonConfig from '../../neon';

export interface NeonFunctionCheckResult {
  ok: boolean;
  url: string;
  httpStatus: number;
  data: unknown;
}

/**
 * Resolves the deployed Neon Function base URL from branch env (`NEON_BRANCH_ID`,
 * `NEON_FUNCTION_HOST_SUFFIX`) via `@neon/env` and invokes the live function.
 */
export function getNeonHelloFunctionUrl(): string {
  parseEnv(neonConfig, ['NEON_BRANCH', 'NEON_BRANCH_ID', 'NEON_FUNCTION_HOST_SUFFIX']);
  return functionBaseUrl('hello');
}

export async function invokeNeonHelloFunction(): Promise<NeonFunctionCheckResult> {
  const url = getNeonHelloFunctionUrl();
  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = JSON.parse(text);
  } catch {
    // Keep raw text if non-JSON
  }
  return {
    ok: res.ok,
    url,
    httpStatus: res.status,
    data,
  };
}
