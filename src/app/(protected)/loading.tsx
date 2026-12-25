import { GlassTableSkeleton } from '@/components/ui/GlassStates';

export default function ProtectedLoading() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="glass-card p-5">
            <div className="h-4 w-24 animate-pulse rounded bg-white/10" />
            <div className="mt-3 h-8 w-16 animate-pulse rounded bg-white/15" />
          </div>
        ))}
      </div>
      <GlassTableSkeleton rows={5} />
    </div>
  );
}
