import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'gym_desk_session';
export const SESSION_DURATION_SECONDS = 8 * 60 * 60; // 8 hours

export interface AuthConfig {
  username: string;
  passwordHash?: string;
  plainPassword?: string;
}

export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigError';
  }
}

export function getAuthConfig(): AuthConfig {
  const username = process.env.MANAGER_USERNAME?.trim();
  const passwordHash = process.env.MANAGER_PASSWORD_HASH?.trim();
  const plainPassword = process.env.MANAGER_PASSWORD;

  if (!username) {
    throw new AuthConfigError(
      'Server authentication is not configured: MANAGER_USERNAME is missing.'
    );
  }

  if (passwordHash) {
    if (!/^\$2[aby]\$\d{2}\$.{53}$/.test(passwordHash)) {
      throw new AuthConfigError(
        'MANAGER_PASSWORD_HASH does not look like a valid bcrypt hash. Check single-quote escaping in .env.local, or use MANAGER_PASSWORD instead.'
      );
    }
    return { username, passwordHash };
  }

  if (plainPassword && plainPassword.length > 0) {
    return { username, plainPassword };
  }

  throw new AuthConfigError(
    'Server authentication is not configured: set MANAGER_PASSWORD (or MANAGER_PASSWORD_HASH) in .env.local.'
  );
}

export function getSessionSecret(): string {
  const explicit = process.env.AUTH_SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return explicit;
  }

  // Fallback for personal/local setups that omit AUTH_SESSION_SECRET
  const username = process.env.MANAGER_USERNAME?.trim() || 'admin';
  const passMaterial =
    process.env.MANAGER_PASSWORD_HASH?.trim() ||
    process.env.MANAGER_PASSWORD ||
    '';

  if (!passMaterial) {
    throw new AuthConfigError(
      'Set AUTH_SESSION_SECRET or MANAGER_PASSWORD in .env.local.'
    );
  }

  return crypto
    .createHash('sha256')
    .update(`gym-desk-session:${username}:${passMaterial}`)
    .digest('hex');
}
