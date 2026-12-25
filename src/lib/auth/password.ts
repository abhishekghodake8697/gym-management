import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { getAuthConfig } from '@/lib/auth/config';
import { findFloorManagerByUsername } from '@/lib/domain/floor-managers-service';
import type { FloorManagerRecord } from '@/lib/domain/types';
import {
  isGitHubStorageConfigured,
  readFloorManagerStore,
} from '@/lib/storage/github-repo';

const BCRYPT_COST = 10;

// Valid dummy hash used to keep execution timing uniform when username does not match
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5xJ9C4x8x8w0J9h7yM4a2F2E2Q5r8Ge';

export function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPasswordHash(
  password: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export async function verifyOwnerCredentials(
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

// Backwards-compatible alias kept for existing tests
export const verifyManagerCredentials = verifyOwnerCredentials;

export type LoginAuthOutcome =
  | { status: 'authenticated'; role: 'owner'; username: string }
  | {
      status: 'authenticated';
      role: 'floor_manager';
      manager: FloorManagerRecord;
    }
  | { status: 'disabled' }
  | { status: 'invalid' };

export async function authenticateGymUser(
  username: string,
  password: string
): Promise<LoginAuthOutcome> {
  const config = getAuthConfig();
  const ownerMatched = await verifyOwnerCredentials(username, password);
  if (ownerMatched) {
    return {
      status: 'authenticated',
      role: 'owner',
      username: config.username,
    };
  }

  if (!isGitHubStorageConfigured()) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    return { status: 'invalid' };
  }

  const { store } = await readFloorManagerStore();
  const found = findFloorManagerByUsername(store.managers, username);
  const hashToVerify = found ? found.passwordHash : DUMMY_BCRYPT_HASH;
  const passwordMatches = await bcrypt.compare(password, hashToVerify);

  if (!found || !passwordMatches) {
    return { status: 'invalid' };
  }

  if (found.status !== 'active') {
    return { status: 'disabled' };
  }

  return {
    status: 'authenticated',
    role: 'floor_manager',
    manager: found,
  };
}
