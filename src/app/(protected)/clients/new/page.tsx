import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ClientForm } from '@/components/clients/ClientForm';
import { ExportExcelButton } from '@/components/ui/ExportExcelButton';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';

export const dynamic = 'force-dynamic';

export default async function NewClientPage() {
  const auth = await requirePageSession();
  const todayIST = getTodayIST();

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/clients"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All clients
          </Link>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white">
            New registration
          </h1>
        </div>

        {auth.permissions.canExportExcel ? (
          <ExportExcelButton
            label="Export Excel"
            filter="all"
            className="self-start px-3.5 py-2 text-xs sm:self-auto"
          />
        ) : null}
      </div>

      <ClientForm mode="create" initialTodayIST={todayIST} />
    </div>
  );
}
