export interface ExcelExportParams {
  filter?: string;
  plan?: string;
  q?: string;
  clientId?: string;
  fallbackFilename?: string;
}

function parseFilenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="([^"]+)"/i.exec(header);
  return match?.[1] || null;
}

export async function downloadExcelFile(
  params: ExcelExportParams = {}
): Promise<string> {
  const query = new URLSearchParams();
  if (params.clientId) {
    query.set('clientId', params.clientId);
  } else {
    query.set('filter', params.filter ?? 'all');
    if (params.plan && params.plan !== 'all') {
      query.set('plan', params.plan);
    }
    if (params.q && params.q.trim()) {
      query.set('q', params.q.trim());
    }
  }

  const res = await fetch(`/api/export?${query.toString()}`, {
    cache: 'no-store',
  });

  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(
      errData.error || "Couldn't prepare the Excel file. Please try again."
    );
  }

  const blob = await res.blob();
  const filename =
    parseFilenameFromDisposition(res.headers.get('Content-Disposition')) ||
    params.fallbackFilename ||
    'tungsten-fitness-export.xlsx';

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return filename;
}
