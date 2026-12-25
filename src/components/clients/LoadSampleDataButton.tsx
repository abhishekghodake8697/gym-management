'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Sparkles, Trash2 } from 'lucide-react';
import { useToast } from '@/components/layout/ToastProvider';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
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

interface RemoveSampleDataButtonProps {
  sampleCount: number;
  className?: string;
  label?: string;
  onRemoved?: (payload: {
    clients: ClientWithStatus[];
    summary: DashboardSummary;
    removedCount: number;
  }) => void;
}

export function RemoveSampleDataButton({
  sampleCount,
  className = 'px-3.5 py-2 text-xs',
  label = 'Remove sample data',
  onRemoved,
}: RemoveSampleDataButtonProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  async function handleConfirmRemove() {
    setRemoving(true);
    try {
      const res = await fetch('/api/clients/sample', {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as {
        removedCount?: number;
        clients?: ClientWithStatus[];
        summary?: DashboardSummary;
        error?: string;
      };

      if (!res.ok || !data.clients || !data.summary) {
        showToast({
          variant: 'error',
          title: "Couldn't remove sample data",
          description: data.error || 'Please try again.',
        });
        return;
      }

      const removedCount = data.removedCount ?? 0;
      setConfirmOpen(false);
      showToast({
        variant: 'success',
        title: `Removed ${removedCount} sample ${removedCount === 1 ? 'client' : 'clients'}`,
      });

      if (onRemoved) {
        onRemoved({
          clients: data.clients,
          summary: data.summary,
          removedCount,
        });
      } else {
        router.refresh();
      }
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't remove sample data",
        description: 'Check your connection and try again.',
      });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={removing}
        onClick={() => setConfirmOpen(true)}
        className={`btn-danger-glass inline-flex items-center gap-1.5 font-medium ${className}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
        {removing ? 'Removing...' : label}
      </button>

      <ConfirmDialog
        open={confirmOpen}
        title="Remove sample clients?"
        description={`This removes the ${sampleCount} sample ${sampleCount === 1 ? 'client' : 'clients'}. Any clients you added manually will stay untouched.`}
        confirmLabel="Remove sample data"
        loading={removing}
        onConfirm={handleConfirmRemove}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
