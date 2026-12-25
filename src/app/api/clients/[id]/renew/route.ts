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
import { logServerError } from '@/lib/server/error-log';
import { mutateClientStore } from '@/lib/storage/github-repo';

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
            'Please check the renewal details.',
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
      `Renew membership ${id}`
    );

    return NextResponse.json(
      { client: enrichClient(result, todayIST) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    logServerError('POST /api/clients/[id]/renew', err);
    return NextResponse.json(
      { error: "Couldn't save. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
