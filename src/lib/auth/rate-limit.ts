interface AttemptBucket {
  count: number;
  firstAttemptAt: number;
  lockedUntil: number | null;
}

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FAILED_ATTEMPTS = 5;

const buckets = new Map<string, AttemptBucket>();

function pruneExpiredBuckets(now: number): void {
  if (buckets.size < 500) return;
  for (const [key, entry] of buckets.entries()) {
    const windowExpired = now - entry.firstAttemptAt > WINDOW_MS;
    const lockExpired = !entry.lockedUntil || entry.lockedUntil <= now;
    if (windowExpired && lockExpired) {
      buckets.delete(key);
    }
  }
}

function getKeys(ip: string, username: string): string[] {
  const cleanIp = ip || 'unknown';
  const cleanUser = username.trim().toLowerCase() || 'anonymous';
  return [`ip:${cleanIp}`, `user:${cleanUser}`];
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

export function checkLoginRateLimit(
  ip: string,
  username: string,
  now: number = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  pruneExpiredBuckets(now);

  for (const key of getKeys(ip, username)) {
    const entry = buckets.get(key);
    if (!entry) continue;

    if (entry.lockedUntil && entry.lockedUntil > now) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.lockedUntil - now) / 1000)
      );
      return { allowed: false, retryAfterSeconds };
    }

    if (now - entry.firstAttemptAt > WINDOW_MS) {
      buckets.delete(key);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailedLogin(
  ip: string,
  username: string,
  now: number = Date.now()
): { locked: boolean; retryAfterSeconds: number; remainingAttempts: number } {
  let maxLockSeconds = 0;
  let minRemaining = MAX_FAILED_ATTEMPTS;

  for (const key of getKeys(ip, username)) {
    const existing = buckets.get(key);
    if (!existing || now - existing.firstAttemptAt > WINDOW_MS) {
      buckets.set(key, {
        count: 1,
        firstAttemptAt: now,
        lockedUntil: null,
      });
      minRemaining = Math.min(minRemaining, MAX_FAILED_ATTEMPTS - 1);
      continue;
    }

    const nextCount = existing.count + 1;
    const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS;
    const lockedUntil = shouldLock ? now + LOCKOUT_MS : existing.lockedUntil;

    buckets.set(key, {
      count: nextCount,
      firstAttemptAt: existing.firstAttemptAt,
      lockedUntil,
    });

    if (lockedUntil && lockedUntil > now) {
      maxLockSeconds = Math.max(
        maxLockSeconds,
        Math.ceil((lockedUntil - now) / 1000)
      );
      minRemaining = 0;
    } else {
      minRemaining = Math.min(
        minRemaining,
        Math.max(0, MAX_FAILED_ATTEMPTS - nextCount)
      );
    }
  }

  return {
    locked: maxLockSeconds > 0,
    retryAfterSeconds: maxLockSeconds,
    remainingAttempts: minRemaining,
  };
}

export function resetLoginRateLimit(ip: string, username: string): void {
  for (const key of getKeys(ip, username)) {
    buckets.delete(key);
  }
}

function getSysAdminKeys(ip: string): string[] {
  const cleanIp = ip || 'unknown';
  return [`sysadmin:ip:${cleanIp}`];
}

export function checkSysAdminRateLimit(
  ip: string,
  now: number = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  pruneExpiredBuckets(now);

  for (const key of getSysAdminKeys(ip)) {
    const entry = buckets.get(key);
    if (!entry) continue;

    if (entry.lockedUntil && entry.lockedUntil > now) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.lockedUntil - now) / 1000)
      );
      return { allowed: false, retryAfterSeconds };
    }

    if (now - entry.firstAttemptAt > WINDOW_MS) {
      buckets.delete(key);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailedSysAdminLogin(
  ip: string,
  now: number = Date.now()
): { locked: boolean; retryAfterSeconds: number; remainingAttempts: number } {
  let maxLockSeconds = 0;
  let minRemaining = MAX_FAILED_ATTEMPTS;

  for (const key of getSysAdminKeys(ip)) {
    const existing = buckets.get(key);
    if (!existing || now - existing.firstAttemptAt > WINDOW_MS) {
      buckets.set(key, {
        count: 1,
        firstAttemptAt: now,
        lockedUntil: null,
      });
      minRemaining = Math.min(minRemaining, MAX_FAILED_ATTEMPTS - 1);
      continue;
    }

    const nextCount = existing.count + 1;
    const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS;
    const lockedUntil = shouldLock ? now + LOCKOUT_MS : existing.lockedUntil;

    buckets.set(key, {
      count: nextCount,
      firstAttemptAt: existing.firstAttemptAt,
      lockedUntil,
    });

    if (lockedUntil && lockedUntil > now) {
      maxLockSeconds = Math.max(
        maxLockSeconds,
        Math.ceil((lockedUntil - now) / 1000)
      );
      minRemaining = 0;
    } else {
      minRemaining = Math.min(
        minRemaining,
        Math.max(0, MAX_FAILED_ATTEMPTS - nextCount)
      );
    }
  }

  return {
    locked: maxLockSeconds > 0,
    retryAfterSeconds: maxLockSeconds,
    remainingAttempts: minRemaining,
  };
}

export function resetSysAdminRateLimit(ip: string): void {
  for (const key of getSysAdminKeys(ip)) {
    buckets.delete(key);
  }
}
