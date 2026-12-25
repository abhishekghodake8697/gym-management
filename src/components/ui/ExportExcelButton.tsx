'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { useToast } from '@/components/layout/ToastProvider';
import { downloadExcelFile } from '@/lib/client/download-excel';

interface ExportExcelButtonProps {
  label?: string;
  filter?: string;
  plan?: string;
  q?: string;
  clientId?: string;
  variant?: 'glass' | 'primary';
  disabled?: boolean;
  className?: string;
  successSubtitle?: string;
}

export function ExportExcelButton({
  label = 'Export Excel',
  filter = 'all',
  plan,
  q,
  clientId,
  variant = 'glass',
  disabled = false,
  className = '',
  successSubtitle,
}: ExportExcelButtonProps) {
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);

  async function handleClick() {
    setExporting(true);
    try {
      const filename = await downloadExcelFile({ filter, plan, q, clientId });
      showToast({
        variant: 'success',
        title: 'Excel file downloaded',
        description: successSubtitle || filename,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Excel export failed',
        description:
          err instanceof Error ? err.message : 'Unable to export spreadsheet.',
      });
    } finally {
      setExporting(false);
    }
  }

  const baseClass =
    variant === 'primary'
      ? 'btn-primary inline-flex items-center justify-center gap-1.5 font-semibold'
      : 'btn-glass inline-flex items-center justify-center gap-1.5 font-medium';

  return (
    <button
      type="button"
      disabled={disabled || exporting}
      onClick={handleClick}
      className={`${baseClass} ${className}`}
    >
      <Download className="h-3.5 w-3.5 shrink-0" />
      <span>{exporting ? 'Exporting...' : label}</span>
    </button>
  );
}
