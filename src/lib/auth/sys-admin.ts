import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { timingSafeStringEqual } from '@/lib/auth/password';
import {
  shouldUseSecureCookie,
  signHmacJson,
  verifyHmacJson,
} from '@/lib/auth/session';

export const SYS_ADMIN_COOKIE_NAME = 'sys_admin_session';
export const SYS_ADMIN_SESSION_TTL_SECONDS = 15 * 60; // Short-lived 15-minute session
const MIN_SUPER_ADMIN_KEY_LENGTH = 16;

export class SysAdminConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SysAdminConfigError';
  }
}

export interface SysAdminSessionPayload {
  scope: 'sys_admin';
  iat: number;
  exp: number;
}

export function getSysAdminKey(): string {
  const key =
    process.env.SYS_ADMIN_KEY?.trim() || process.env.SUPER_ADMIN_KEY?.trim();

  if (!key) {
    throw new SysAdminConfigError(
      'SYS_ADMIN_KEY environment variable is missing.'
    );
  }

  if (key.length < MIN_SUPER_ADMIN_KEY_LENGTH) {
    throw new SysAdminConfigError(
      `SYS_ADMIN_KEY must be at least ${MIN_SUPER_ADMIN_KEY_LENGTH} characters long.`
    );
  }

  return key;
}

function getSysAdminSigningSecret(): string {
  const adminKey = getSysAdminKey();
  const baseSecret = process.env.AUTH_SESSION_SECRET?.trim() || '';
  return crypto
    .createHash('sha256')
    .update(`tungsten-sys-admin-session-v1:${adminKey}:${baseSecret}`)
    .digest('hex');
}

export function verifySuperAdminKey(submittedKey: string): boolean {
  const configuredKey = getSysAdminKey();
  if (!submittedKey || typeof submittedKey !== 'string') {
    return false;
  }
  return timingSafeStringEqual(submittedKey, configuredKey);
}

export async function signSysAdminSessionToken(
  nowSeconds: number = Math.floor(Date.now() / 1000),
  ttlSeconds: number = SYS_ADMIN_SESSION_TTL_SECONDS
): Promise<{ token: string; expiresAt: number }> {
  const secret = getSysAdminSigningSecret();
  const payload: SysAdminSessionPayload = {
    scope: 'sys_admin',
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
  };
  const token = await signHmacJson(payload, secret);
  return { token, expiresAt: payload.exp };
}

export async function verifySysAdminSessionToken(
  token: string | undefined | null,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): Promise<SysAdminSessionPayload | null> {
  if (!token || typeof token !== 'string') {
    return null;
  }

  try {
    const secret = getSysAdminSigningSecret();
    const parsed = await verifyHmacJson<Partial<SysAdminSessionPayload>>(
      token,
      secret
    );
    if (!parsed) {
      return null;
    }

    if (
      parsed.scope !== 'sys_admin' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    if (parsed.exp <= nowSeconds) {
      return null;
    }

    return {
      scope: 'sys_admin',
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function createSysAdminCookieAttributes(
  request: Request,
  isLogout: boolean = false
) {
  return {
    name: SYS_ADMIN_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: shouldUseSecureCookie(request),
    path: '/',
    maxAge: isLogout ? 0 : SYS_ADMIN_SESSION_TTL_SECONDS,
  };
}

export async function getSysAdminSession(): Promise<SysAdminSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SYS_ADMIN_COOKIE_NAME)?.value;
  return verifySysAdminSessionToken(token);
}

export async function requireSysAdminApiSession(): Promise<
  | { session: SysAdminSessionPayload; errorResponse?: never }
  | { session?: never; errorResponse: NextResponse }
> {
  const session = await getSysAdminSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Administrator authentication required.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }
  return { session };
}
