import { NextRequest, NextResponse } from 'next/server';
import {
  requireApiSession,
  requireOwnerApiSession,
} from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  applyClientDeletion,
  applyClientUpdate,
  DomainError,
  enrichClient,
} from '@/lib/domain/clients-service';
import {
  clientPayloadSchema,
  extractZodFieldErrors,
} from '@/lib/domain/schemas';
import { logServerError } from '@/lib/server/error-log';
import {
  mutateClientStore,
  readClientStore,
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
      { status: err.statusCode }
    );
  }
  logServerError(context, err);
  return NextResponse.json(
    { error: fallbackMessage },
    { status: 500, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const { store } = await readClientStore();
    const found = store.clients.find((c) => c.id === id);

    if (!found) {
      return NextResponse.json(
        { error: 'Client not found.' },
        { status: 404 }
      );
    }

    const todayIST = getTodayIST();
    return NextResponse.json(
      { client: enrichClient(found, todayIST), todayIST },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleRouteError(
      'GET /api/clients/[id]',
      err,
      "Couldn't load client details. Please try again."
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = clientPayloadSchema.safeParse(body);

    if (!parsed.success) {
      const fieldErrors = extractZodFieldErrors(parsed.error.issues);
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Please fix the highlighted fields.',
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const todayIST = getTodayIST();
    const { result } = await mutateClientStore(
      (store) => {
        const updated = applyClientUpdate(store, id, parsed.data);
        return {
          nextStore: updated.nextStore,
          result: updated.client,
        };
      },
      `Update client ${id}`
    );

    return NextResponse.json(
      { client: enrichClient(result, todayIST) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleRouteError(
      'PATCH /api/clients/[id]',
      err,
      "Couldn't save. Please try again."
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const { result } = await mutateClientStore(
      (store) => {
        const deleted = applyClientDeletion(store, id);
        return {
          nextStore: deleted.nextStore,
          result: deleted.deletedClient,
        };
      },
      `Delete client ${id}`
    );

    return NextResponse.json(
      { ok: true, deletedId: result.id },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleRouteError(
      'DELETE /api/clients/[id]',
      err,
      "Couldn't remove client. Please try again."
    );
  }
}
