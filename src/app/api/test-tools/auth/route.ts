import { NextResponse } from 'next/server';
import { TEST_TOOLS_COOKIE_NAME } from '@/lib/constants';
import {
  createTestToolsSessionToken,
  isAuthorizedTestToolsRequest,
  verifyTestToolsKey,
} from '@/lib/security';

export async function GET(request: Request) {
  const authenticated = await isAuthorizedTestToolsRequest(request);
  return NextResponse.json({ ok: true, authenticated }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  let body: { accessKey?: unknown };
  try {
    body = (await request.json()) as { accessKey?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const candidate = typeof body.accessKey === 'string' ? body.accessKey : '';
  if (!candidate || !verifyTestToolsKey(candidate)) {
    return NextResponse.json(
      { ok: false, authenticated: false, error: 'Invalid evaluator access key.' },
      { status: 401 }
    );
  }

  const token = createTestToolsSessionToken();
  const response = NextResponse.json({ ok: true, authenticated: true });
  response.cookies.set(TEST_TOOLS_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, authenticated: false });
  response.cookies.set(TEST_TOOLS_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
