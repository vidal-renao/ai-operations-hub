import { SkeletonBlock, SkeletonRows } from '@/components/skeleton';

/** Instant on-brand pending state for the ticket list RSC data fetch (FR-HARD-02). */
export default function TicketsLoading(): React.ReactElement {
  return (
    <div className="p-6 max-w-5xl">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <SkeletonBlock className="h-6 w-40" />
          <SkeletonBlock className="h-3 w-56 mt-2" />
        </div>
        <SkeletonBlock className="h-9 w-28" />
      </header>
      <SkeletonRows rows={8} />
    </div>
  );
}
