'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useToast } from '@/components/layout/ToastProvider';
import type { ClientWithStatus, DashboardSummary } from '@/lib/domain/types';

interface LoadSampleDataButtonProps {
  className?: string;
  label?: string;
  onLoaded?: (payload: {
    clients: ClientWithStatus[];
    summary: DashboardSummary;
    addedCount: number;
  }) => void;
}

export function LoadSampleDataButton({
  className = 'px-3.5 py-2 text-xs',
  label = 'Load sample data',
  onLoaded,
}: LoadSampleDataButtonProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);

  async function handleLoad() {
    setLoading(true);
    try {
      const res = await fetch('/api/clients/sample', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as {
        addedCount?: number;
        skippedCount?: number;
        clients?: ClientWithStatus[];
        summary?: DashboardSummary;
        error?: string;
      };

      if (!res.ok || !data.clients || !data.summary) {
        showToast({
          variant: 'error',
          title: "Couldn't load sample data",
          description: data.error || 'Please try again.',
        });
        return;
      }

      const addedCount = data.addedCount ?? 0;
      if (addedCount > 0) {
        showToast({
          variant: 'success',
          title: `Loaded ${addedCount} sample ${addedCount === 1 ? 'client' : 'clients'}`,
        });
      } else {
        showToast({
          variant: 'info',
          title: 'Sample clients already present',
        });
      }

      if (onLoaded) {
        onLoaded({
          clients: data.clients,
          summary: data.summary,
          addedCount,
        });
      } else {
        router.refresh();
      }
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't load sample data",
        description: 'Check your connection and try again.',
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      disabled={loading}
      onClick={handleLoad}
      className={`btn-glass inline-flex items-center gap-1.5 font-medium ${className}`}
    >
      <Sparkles className="h-3.5 w-3.5 text-teal-300" />
      {loading ? 'Loading sample...' : label}
    </button>
  );
}
