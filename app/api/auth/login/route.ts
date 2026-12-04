import { NextResponse } from 'next/server';
import { handleApiError, readJson } from '@/lib/api-helpers';
import {
  getSessionCookieOptions,
  loginWithCredentials,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await readJson<{ identifier?: string; username?: string; password?: string }>(
      request,
    );
    const identifier = body.identifier ?? body.username ?? '';
    const password = body.password ?? '';

    const { user, token, expiresAt } = await loginWithCredentials({ identifier, password });
    const response = NextResponse.json({ user });
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
