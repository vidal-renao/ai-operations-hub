'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/** Top bar + collapsible menu for screens below `md`. Closes itself after navigation. */
export function MobileNav({ tenantName, menuLabel, closeLabel, children }: {
  tenantName: string; menuLabel: string; closeLabel: string; children: ReactNode;
}): React.ReactElement {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]);

  return (
    <header className="md:hidden bg-ink text-white">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="text-subhead font-semibold truncate">{tenantName}</span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav-panel"
          className="rounded-md px-3 py-1.5 text-body border border-sidebar-active hover:bg-sidebar-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {open ? closeLabel : menuLabel}
        </button>
      </div>
      <div id="mobile-nav-panel" hidden={!open} className="border-t border-sidebar-active max-h-[70vh] overflow-y-auto pb-3">
        {children}
      </div>
    </header>
  );
}
