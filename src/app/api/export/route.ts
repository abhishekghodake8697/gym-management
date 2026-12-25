import { NextRequest, NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  type ExpiringFilter,
  filterExpiringClients,
} from '@/lib/domain/clients-service';
import { generateClientsWorkbookBuffer } from '@/lib/domain/excel';
import {
  readClientStore,
  StorageConfigError,
  StorageOperationError,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

const VALID_FILTERS = new Set<ExpiringFilter>([
  '7',
  '15',
  '30',
  '60',
  'expired',
  'all',
]);

const SHEET_TITLES: Record<ExpiringFilter, string> = {
  '7': 'Expiring in 7 days',
  '15': 'Expiring in 15 days',
  '30': 'Expiring in 30 days',
  '60': 'Expiring in 60 days',
  expired: 'Already expired',
  all: 'All clients',
};

export async function GET(request: NextRequest) {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const rawFilter = request.nextUrl.searchParams.get('filter') ?? '60';
    const filter: ExpiringFilter = VALID_FILTERS.has(rawFilter as ExpiringFilter)
      ? (rawFilter as ExpiringFilter)
      : '60';

    const { store } = await readClientStore();
    const todayIST = getTodayIST();
    const filtered = filterExpiringClients(store.clients, filter, todayIST);
    const buffer = await generateClientsWorkbookBuffer(
      filtered,
      SHEET_TITLES[filter],
      todayIST
    );

    const filename = `tungsten-fitness-${filter === 'expired' ? 'already-expired' : filter === 'all' ? 'all-clients' : `expiring-${filter}d`}-${todayIST}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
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
      err instanceof Error ? err.message : 'Failed to generate Excel export.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
