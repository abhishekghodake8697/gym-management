import { NextRequest, NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  applyClientRenewal,
  DomainError,
  enrichClient,
} from '@/lib/domain/clients-service';
import {
  extractZodFieldErrors,
  renewClientSchema,
} from '@/lib/domain/schemas';
import {
  mutateClientStore,
  StorageConfigError,
  StorageOperationError,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export async function POST(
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
    const parsed = renewClientSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Invalid renewal details provided.',
          fieldErrors: extractZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const todayIST = getTodayIST();
    const { result } = await mutateClientStore(
      (store) => {
        const renewed = applyClientRenewal(store, id, parsed.data);
        return {
          nextStore: renewed.nextStore,
          result: renewed.client,
        };
      },
      `Renew membership ${id} (${parsed.data.plan})`
    );

    return NextResponse.json({
      client: enrichClient(result, todayIST),
    });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof StorageConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof StorageOperationError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    const message =
      err instanceof Error ? err.message : 'Failed to renew membership.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
