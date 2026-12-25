import { NextRequest, NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  buildNewClientRecord,
  computeDashboardSummary,
  DomainError,
  enrichClient,
  enrichClients,
  findClientsByPhone,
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

function handleApiError(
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

export async function GET(request: NextRequest) {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { store } = await readClientStore();
    const todayIST = getTodayIST();

    const checkPhone = request.nextUrl.searchParams.get('checkPhone');
    if (checkPhone !== null) {
      const excludeId =
        request.nextUrl.searchParams.get('excludeId') ?? undefined;
      const matches = findClientsByPhone(
        store.clients,
        checkPhone,
        excludeId
      ).map((c) => ({
        id: c.id,
        fullName: c.fullName,
        phone: c.phone,
        endDate: c.endDate,
      }));
      return NextResponse.json(
        { matches },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const clients = enrichClients(store.clients, todayIST);
    const summary = computeDashboardSummary(store.clients, todayIST);

    return NextResponse.json(
      { clients, summary, todayIST },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleApiError(
      'GET /api/clients',
      err,
      "Couldn't load clients. Please try again."
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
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
    let duplicateMatches: Array<{ id: string; fullName: string }> = [];

    const { result } = await mutateClientStore(
      (store) => {
        duplicateMatches = findClientsByPhone(
          store.clients,
          parsed.data.phone
        ).map((c) => ({ id: c.id, fullName: c.fullName }));

        const built = buildNewClientRecord(store, parsed.data);
        return {
          nextStore: built.nextStore,
          result: built.client,
        };
      },
      `Register client: ${parsed.data.fullName.trim()}`
    );

    return NextResponse.json(
      {
        client: enrichClient(result, todayIST),
        duplicatePhoneMatches: duplicateMatches,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleApiError(
      'POST /api/clients',
      err,
      "Couldn't save. Please try again."
    );
  }
}
