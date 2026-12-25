import { NextRequest, NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  enrichClient,
  enrichClients,
  type ExpiringFilter,
  filterExpiringClients,
} from '@/lib/domain/clients-service';
import { PLAN_OPTIONS } from '@/lib/domain/constants';
import { generateClientsWorkbookBuffer } from '@/lib/domain/excel';
import type { ClientWithStatus, MembershipPlan } from '@/lib/domain/types';
import {
  readClientStore,
  StorageConfigError,
  StorageOperationError,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

type ExportFilter = ExpiringFilter | 'active' | 'expiring';

const VALID_FILTERS = new Set<ExportFilter>([
  '7',
  '15',
  '30',
  '60',
  'expired',
  'all',
  'active',
  'expiring',
]);

const VALID_PLANS = new Set<MembershipPlan>(PLAN_OPTIONS);

const SHEET_TITLES: Record<ExportFilter, string> = {
  '7': 'Expiring in 7 days',
  '15': 'Expiring in 15 days',
  '30': 'Expiring in 30 days',
  '60': 'Expiring in 60 days',
  expiring: 'Expiring in 60 days',
  active: 'Active clients',
  expired: 'Already expired',
  all: 'All clients',
};

function matchesSearchQuery(client: ClientWithStatus, queryRaw: string): boolean {
  const query = queryRaw.trim().toLowerCase();
  if (!query) return true;
  const digitsOnlyQuery = query.replace(/\D/g, '');
  const nameMatch = client.fullName.toLowerCase().includes(query);
  const idMatch = client.id.toLowerCase().includes(query);
  const phoneMatch =
    client.phone.toLowerCase().includes(query) ||
    (digitsOnlyQuery.length >= 3 &&
      client.phone.replace(/\D/g, '').includes(digitsOnlyQuery));
  return nameMatch || idMatch || phoneMatch;
}

export async function GET(request: NextRequest) {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const clientId = searchParams.get('clientId')?.trim();
    const { store } = await readClientStore();
    const todayIST = getTodayIST();

    if (clientId) {
      const target = store.clients.find((c) => c.id === clientId);
      if (!target) {
        return NextResponse.json(
          { error: `Client ${clientId} was not found.` },
          { status: 404 }
        );
      }

      const enriched = enrichClient(target, todayIST);
      const buffer = await generateClientsWorkbookBuffer(
        [enriched],
        `${enriched.id} ${enriched.fullName}`,
        todayIST,
        true
      );
      const safeId = enriched.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const filename = `tungsten-fitness-${safeId}-${todayIST}.xlsx`;

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const rawFilter = searchParams.get('filter') ?? 'all';
    const filter: ExportFilter = VALID_FILTERS.has(rawFilter as ExportFilter)
      ? (rawFilter as ExportFilter)
      : 'all';

    let rows: ClientWithStatus[];
    if (filter === 'active') {
      rows = enrichClients(store.clients, todayIST)
        .filter((c) => c.isActive)
        .sort((a, b) => a.endDate.localeCompare(b.endDate));
    } else if (filter === 'expiring') {
      rows = filterExpiringClients(store.clients, '60', todayIST);
    } else {
      rows = filterExpiringClients(store.clients, filter, todayIST);
    }

    const planParam = searchParams.get('plan')?.trim();
    if (planParam && VALID_PLANS.has(planParam as MembershipPlan)) {
      rows = rows.filter((c) => c.plan === planParam);
    }

    const queryParam = searchParams.get('q') ?? '';
    if (queryParam.trim()) {
      rows = rows.filter((c) => matchesSearchQuery(c, queryParam));
    }

    const buffer = await generateClientsWorkbookBuffer(
      rows,
      SHEET_TITLES[filter],
      todayIST
    );

    const filterSlug =
      filter === 'expired'
        ? 'already-expired'
        : filter === 'all'
        ? 'all-clients'
        : filter === 'active'
        ? 'active-clients'
        : filter === 'expiring'
        ? 'expiring-60d'
        : `expiring-${filter}d`;

    const filename = `tungsten-fitness-${filterSlug}-${todayIST}.xlsx`;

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
