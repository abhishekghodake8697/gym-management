import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { getAuthConfig } from '@/lib/auth/config';

// Valid dummy hash used to keep execution timing uniform when username does not match
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5xJ9C4x8x8w0J9h7yM4a2F2E2Q5r8Ge';

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function verifyManagerCredentials(
  username: string,
  password: string
): Promise<boolean> {
  const config = getAuthConfig();
  const normalizedInputUser = username.trim();
  const usernameMatches = timingSafeStringEqual(
    normalizedInputUser,
    config.username
  );

  if (config.passwordHash) {
    const hashToCheck = usernameMatches ? config.passwordHash : DUMMY_BCRYPT_HASH;
    const passwordMatches = await bcrypt.compare(password, hashToCheck);
    return usernameMatches && passwordMatches;
  }

  const passwordMatches = timingSafeStringEqual(
    password,
    config.plainPassword ?? ''
  );
  return usernameMatches && passwordMatches;
}
