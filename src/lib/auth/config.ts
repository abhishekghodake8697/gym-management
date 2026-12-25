export const SESSION_COOKIE_NAME = 'gym_desk_session';
export const SESSION_DURATION_SECONDS = 8 * 60 * 60; // 8 hours

export interface AuthConfig {
  username: string;
  passwordHash: string;
  sessionSecret: string;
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
  const sessionSecret = process.env.AUTH_SESSION_SECRET?.trim();

  if (!username) {
    throw new AuthConfigError(
      'Server authentication is not configured: MANAGER_USERNAME is missing.'
    );
  }
  if (!passwordHash) {
    throw new AuthConfigError(
      'Server authentication is not configured: MANAGER_PASSWORD_HASH is missing.'
    );
  }
  if (!/^\$2[aby]\$\d{2}\$.{53}$/.test(passwordHash)) {
    throw new AuthConfigError(
      'MANAGER_PASSWORD_HASH does not look like a valid bcrypt hash. Check single-quote escaping in .env.local.'
    );
  }
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new AuthConfigError(
      'AUTH_SESSION_SECRET must be set and at least 32 characters long.'
    );
  }

  return { username, passwordHash, sessionSecret };
}

export function getSessionSecret(): string {
  const sessionSecret = process.env.AUTH_SESSION_SECRET?.trim();
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new AuthConfigError(
      'AUTH_SESSION_SECRET must be set and at least 32 characters long.'
    );
  }
  return sessionSecret;
}
