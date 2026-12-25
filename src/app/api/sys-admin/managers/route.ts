import { NextRequest, NextResponse } from 'next/server';
import { hashPassword } from '@/lib/auth/password';
import { requireSysAdminApiSession } from '@/lib/auth/sys-admin';
import { DomainError } from '@/lib/domain/clients-service';
import {
  buildNewFloorManagerRecord,
  toPublicFloorManager,
} from '@/lib/domain/floor-managers-service';
import {
  createFloorManagerSchema,
  extractZodFieldErrors,
} from '@/lib/domain/schemas';
import { logServerError } from '@/lib/server/error-log';
import {
  mutateFloorManagerStore,
  readFloorManagerStore,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

function handleRouteError(
  context: string,
  err: unknown,
  fallbackMessage: string
): NextResponse {
  if (err instanceof DomainError) {
    return NextResponse.json(
      { error: err.message },
      { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  logServerError(context, err);
  return NextResponse.json(
    { error: fallbackMessage },
    { status: 500, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET() {
  const auth = await requireSysAdminApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { store } = await readFloorManagerStore();
    return NextResponse.json(
      {
        managers: store.managers.map(toPublicFloorManager),
        auditLogs: store.auditLogs,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleRouteError(
      'GET /api/sys-admin/managers',
      err,
      "Couldn't load floor manager accounts. Please try again."
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireSysAdminApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = createFloorManagerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Please fix the highlighted fields.',
          fieldErrors: extractZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.temporaryPassword);
    const reservedOwnerUsername = process.env.MANAGER_USERNAME?.trim();

    const { store, result: manager } = await mutateFloorManagerStore(
      (latestStore) => {
        const built = buildNewFloorManagerRecord(
          latestStore,
          {
            fullName: parsed.data.fullName,
            phone: parsed.data.phone,
            username: parsed.data.username,
          },
          passwordHash,
          reservedOwnerUsername
        );
        return {
          nextStore: built.nextStore,
          result: built.manager,
        };
      },
      `Add floor manager @${parsed.data.username}`
    );

    return NextResponse.json(
      {
        manager: toPublicFloorManager(manager),
        managers: store.managers.map(toPublicFloorManager),
        auditLogs: store.auditLogs,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleRouteError(
      'POST /api/sys-admin/managers',
      err,
      "Couldn't create floor manager. Please try again."
    );
  }
}
