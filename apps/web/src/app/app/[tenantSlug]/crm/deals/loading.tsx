import { SkeletonBlock, SkeletonRows } from '@/components/skeleton';

/** Instant on-brand pending state for the CRM list RSC data fetch (FR-HARD-02). */
export default function CrmListLoading(): React.ReactElement {
  return (
    <div className="p-6 max-w-5xl" aria-busy="true">
      <header className="mb-6 flex items-center justify-between">
        <SkeletonBlock className="h-6 w-40" />
        <SkeletonBlock className="h-9 w-32" />
      </header>
      <SkeletonRows rows={8} />
    </div>
  );
}
