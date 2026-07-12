import { SkeletonBlock, SkeletonMetricCard, SkeletonRows } from '@/components/skeleton';

/** Instant on-brand pending state for the dashboard RSC data fetch (FR-HARD-02). */
export default function DashboardLoading(): React.ReactElement {
  return (
    <div className="p-6 max-w-5xl">
      <header className="mb-6">
        <SkeletonBlock className="h-6 w-56" />
        <SkeletonBlock className="h-3 w-72 mt-2" />
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SkeletonMetricCard />
        <SkeletonMetricCard />
        <SkeletonMetricCard />
      </div>

      <section className="mt-10">
        <SkeletonBlock className="h-3 w-32 mb-3" />
        <SkeletonRows rows={6} />
      </section>
    </div>
  );
}
