import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { cache } from 'react';
import { SESSION_COOKIE_NAME } from '@/lib/auth/config';
import { getRolePermissions } from '@/lib/auth/permissions';
import { type SessionPayload, verifySessionToken } from '@/lib/auth/session';
import { toPublicFloorManager } from '@/lib/domain/floor-managers-service';
import type {
  FloorManagerPublic,
  UserPermissions,
  UserRole,
} from '@/lib/domain/types';
import {
  isGitHubStorageConfigured,
  readFloorManagerStore,
} from '@/lib/storage/github-repo';

export interface ActiveGymAuth {
  session: SessionPayload;
  role: UserRole;
  permissions: UserPermissions;
  mustChangePassword: boolean;
  displayName: string;
  manager?: FloorManagerPublic;
}

export type ResolveAuthResult =
  | { valid: true; auth: ActiveGymAuth }
  | { valid: false; hadToken: boolean };

export async function resolveActiveGymAuth(
  token: string | undefined | null
): Promise<ResolveAuthResult> {
  const session = await verifySessionToken(token);
  if (!session) {
    return { valid: false, hadToken: Boolean(token) };
  }

  if (session.role === 'owner') {
    return {
      valid: true,
      auth: {
        session,
        role: 'owner',
        permissions: getRolePermissions('owner'),
        mustChangePassword: false,
        displayName: session.sub,
      },
    };
  }

  if (!isGitHubStorageConfigured()) {
    return { valid: false, hadToken: true };
  }

  const { store } = await readFloorManagerStore();
  const manager = store.managers.find((m) => m.id === session.uid);

  if (
    !manager ||
    manager.status !== 'active' ||
    manager.sessionVersion !== (session.sv ?? 1)
  ) {
    return { valid: false, hadToken: true };
  }

  const mustChangePassword = Boolean(manager.mustChangePassword || session.mcp);
  return {
    valid: true,
    auth: {
      session: {
        ...session,
        sub: manager.username,
        mcp: mustChangePassword,
      },
      role: 'floor_manager',
      manager: toPublicFloorManager(manager),
      permissions: getRolePermissions('floor_manager'),
      mustChangePassword,
      displayName: manager.fullName,
    },
  };
}

const getCachedCookieAuth = cache(async (): Promise<ResolveAuthResult> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return resolveActiveGymAuth(token);
});

export async function getServerAuthContext(): Promise<ActiveGymAuth | null> {
  const resolved = await getCachedCookieAuth();
  return resolved.valid ? resolved.auth : null;
}

export async function getServerSession(): Promise<SessionPayload | null> {
  const auth = await getServerAuthContext();
  return auth?.session ?? null;
}

export async function requirePageSession(): Promise<ActiveGymAuth> {
  const auth = await getServerAuthContext();
  if (!auth) {
    redirect('/login');
  }
  if (auth.mustChangePassword) {
    redirect('/change-password');
  }
  return auth;
}

export async function requireOwnerPageSession(): Promise<ActiveGymAuth> {
  const auth = await requirePageSession();
  if (auth.role !== 'owner') {
    redirect('/');
  }
  return auth;
}

export async function requirePasswordChangePageSession(): Promise<ActiveGymAuth> {
  const auth = await getServerAuthContext();
  if (!auth) {
    redirect('/login');
  }
  if (!auth.mustChangePassword) {
    redirect('/');
  }
  return auth;
}

export async function requireApiSession(options?: {
  allowDuringPasswordChange?: boolean;
}): Promise<
  | { auth: ActiveGymAuth; session: SessionPayload; errorResponse?: never }
  | { auth?: never; session?: never; errorResponse: NextResponse }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const resolved = await resolveActiveGymAuth(token);

  if (!resolved.valid) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Please sign in to continue.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  const { auth } = resolved;
  if (auth.mustChangePassword && !options?.allowDuringPasswordChange) {
    return {
      errorResponse: NextResponse.json(
        {
          error: 'You must change your temporary password before continuing.',
          code: 'PASSWORD_CHANGE_REQUIRED',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  return { auth, session: auth.session };
}

export async function requireOwnerApiSession(): Promise<
  | { auth: ActiveGymAuth; session: SessionPayload; errorResponse?: never }
  | { auth?: never; session?: never; errorResponse: NextResponse }
> {
  const result = await requireApiSession();
  if (result.errorResponse) {
    return result;
  }

  if (result.auth.role !== 'owner') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Only the gym owner has permission for this action.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      ),
    };
  }

  return result;
}
