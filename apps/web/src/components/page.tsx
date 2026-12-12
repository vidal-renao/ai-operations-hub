import type { ReactNode } from 'react';

/** Consistent page header for platform pages: title, optional subtitle and actions. */
export function PageHeader({ title, subtitle, action }: {
  title: string; subtitle?: string | undefined; action?: ReactNode;
}): React.ReactElement {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        <h1 className="text-h2 font-bold text-ink">{title}</h1>
        {subtitle !== undefined && subtitle !== '' && <p className="text-hub-slate-600 mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Shown when the session lacks the permission for a page (server-side check). */
export function NoAccess({ title, body }: { title: string; body: string }): React.ReactElement {
  return (
    <div className="p-6 max-w-2xl">
      <div role="alert" className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-6">
        <h1 className="text-h2 font-bold text-ink">{title}</h1>
        <p className="text-hub-slate-600 mt-2">{body}</p>
      </div>
    </div>
  );
}

export const TABLE_WRAP = 'rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
export const TABLE_HEAD = 'bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide';
export const TH_CELL = 'px-4 py-3 text-left';
export const EMPTY_BOX = 'text-hub-slate-600 py-12 text-center rounded-lg border border-hub-slate-200 bg-white';
