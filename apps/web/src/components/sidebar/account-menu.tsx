import Link from 'next/link';

export interface AccountMenuProps {
  /** Show "switch organisation" only when the user belongs to more than one tenant. */
  canSwitch: boolean;
  /** Server action that ends the session. */
  signOut: () => Promise<void>;
  labels: { aria: string; switchOrg: string; signOut: string };
  /** `top` in the scrolling mobile panel (reachable without scrolling a long list), `bottom` in the desktop sidebar. */
  position: 'top' | 'bottom';
}

/** Account actions at the bottom of the navigation (AUTH_MODE=entra only; see the tenant layout). */
export function AccountMenu({ canSwitch, signOut, labels, position }: AccountMenuProps) {
  const item = 'flex w-full items-center mx-2 px-3 py-2 rounded-md text-left text-body text-hub-slate-400 hover:text-white hover:bg-sidebar-active transition-colors';
  return (
    <div role="group" aria-label={labels.aria} className={`${position === 'top' ? 'border-b' : 'border-t'} border-sidebar-active py-2`}>
      {canSwitch && (
        <Link href="/" className={item} style={{ width: 'calc(100% - 1rem)' }}>{labels.switchOrg}</Link>
      )}
      <form action={signOut}>
        <button type="submit" className={item} style={{ width: 'calc(100% - 1rem)' }}>{labels.signOut}</button>
      </form>
    </div>
  );
}
