/**
 * On-brand loading primitives (FR-HARD-02). Skeletons, not spinners, so RSC data fetches have an
 * instant pending state that matches the final layout. Pulse is `motion-safe` only, honouring
 * `prefers-reduced-motion` (ADR-003 quality floor).
 */

export function SkeletonBlock({ className = '' }: { className?: string }): React.ReactElement {
  return <div className={`motion-safe:animate-pulse rounded bg-hub-slate-200 ${className}`} />;
}

export function SkeletonMetricCard(): React.ReactElement {
  return (
    <div className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5 flex flex-col gap-3">
      <SkeletonBlock className="h-3 w-24" />
      <SkeletonBlock className="h-8 w-20" />
      <SkeletonBlock className="h-3 w-16" />
      <SkeletonBlock className="h-3 w-28 mt-2" />
    </div>
  );
}

export function SkeletonRows({ rows = 6 }: { rows?: number }): React.ReactElement {
  return (
    <ul className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-3.5">
          <SkeletonBlock className="h-3 w-40" />
          <SkeletonBlock className="h-3 w-20" />
          <SkeletonBlock className="h-3 w-12 ml-auto" />
        </li>
      ))}
    </ul>
  );
}
