import {
  getSessionSecret,
  INACTIVITY_TIMEOUT_SECONDS,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/config';
import type { UserRole } from '@/lib/domain/types';

export interface SessionPayload {
  sub: string;
  role: UserRole;
  uid?: string;
  sv?: number;
  mcp?: boolean;
  iat: number;
  lastActivity: number;
  exp: number;
}

export interface SignSessionIdentity {
  sub: string;
  role: UserRole;
  uid?: string;
  sv?: number;
  mcp?: boolean;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLength);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signHmacJson(
  payload: object,
  secret: string
): Promise<string> {
  const payloadB64 = toBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const signatureBuffer = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(payloadB64)
  );
  const sigB64 = toBase64Url(new Uint8Array(signatureBuffer));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyHmacJson<T>(
  token: string | undefined | null,
  secret: string
): Promise<T | null> {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return null;
  }

  try {
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(sigB64);
    const sigCopy = new Uint8Array(sigBytes.length);
    sigCopy.set(sigBytes);

    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      sigCopy.buffer,
      textEncoder.encode(payloadB64)
    );
    if (!valid) {
      return null;
    }

    const decoded = textDecoder.decode(fromBase64Url(payloadB64));
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

export async function signSessionToken(
  identity: string | SignSessionIdentity,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  timeoutSeconds: number = INACTIVITY_TIMEOUT_SECONDS
): Promise<{ token: string; expiresAt: number }> {
  const secret = getSessionSecret();
  const normalized: SignSessionIdentity =
    typeof identity === 'string'
      ? { sub: identity, role: 'owner', mcp: false }
      : identity;

  const payload: SessionPayload = {
    sub: normalized.sub,
    role: normalized.role,
    ...(normalized.uid ? { uid: normalized.uid } : {}),
    ...(typeof normalized.sv === 'number' ? { sv: normalized.sv } : {}),
    ...(normalized.mcp ? { mcp: true } : {}),
    iat: nowSeconds,
    lastActivity: nowSeconds,
    exp: nowSeconds + timeoutSeconds,
  };

  const token = await signHmacJson(payload, secret);
  return {
    token,
    expiresAt: payload.exp,
  };
}

export async function verifySessionToken(
  token: string | undefined | null,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') {
    return null;
  }

  try {
    const secret = getSessionSecret();
    const parsed = await verifyHmacJson<Partial<SessionPayload>>(token, secret);
    if (!parsed) {
      return null;
    }

    if (
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    if (parsed.exp <= nowSeconds) {
      return null;
    }

    const lastActivity =
      typeof parsed.lastActivity === 'number' ? parsed.lastActivity : parsed.iat;

    if (nowSeconds - lastActivity >= INACTIVITY_TIMEOUT_SECONDS) {
      return null;
    }

    const role: UserRole =
      parsed.role === 'floor_manager' ? 'floor_manager' : 'owner';

    if (role === 'floor_manager') {
      if (typeof parsed.uid !== 'string' || !parsed.uid) {
        return null;
      }
      if (typeof parsed.sv !== 'number' || parsed.sv < 1) {
        return null;
      }
    }

    return {
      sub: parsed.sub,
      role,
      ...(parsed.uid ? { uid: parsed.uid } : {}),
      ...(typeof parsed.sv === 'number' ? { sv: parsed.sv } : {}),
      mcp: Boolean(parsed.mcp),
      iat: parsed.iat,
      lastActivity,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function shouldUseSecureCookie(request: Request): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const proto = forwardedProto
    ? forwardedProto.split(',')[0].trim().toLowerCase()
    : '';
  if (proto === 'https' || request.url.startsWith('https://')) {
    return true;
  }
  if (process.env.VERCEL === '1') {
    return true;
  }
  const host = request.headers.get('host')?.toLowerCase() ?? '';
  const isLocal =
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1') ||
    host.startsWith('[::1]');
  return isLocal || process.env.NODE_ENV === 'production';
}

/**
 * Returns cookie attributes for a browser session cookie with NO Max-Age or Expires.
 * Pass isLogout = true only when deleting the cookie on sign-out or expiry.
 */
export function createSessionCookieAttributes(
  request: Request,
  isLogout: boolean = false
) {
  const base = {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: shouldUseSecureCookie(request),
    path: '/',
  };

  if (isLogout) {
    return { ...base, maxAge: 0 };
  }

  return base;
}
