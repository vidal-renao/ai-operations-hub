'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { makeT } from '@/lib/platform-text';
import { mapMembersError } from '@/lib/members/form-errors';

interface Props {
  tenantSlug: string;
  membershipId: string;
  /** Display name or email, used only in accessible names and the confirmation text. */
  label: string;
  status: string;
  roleId: string | null;
  roles: readonly { id: string; name: string }[];
  /** `platform` message namespace. */
  messages: Record<string, unknown>;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';
const BTN = `px-3 py-1.5 rounded-md border border-hub-slate-300 text-small text-ink hover:bg-hub-slate-50 disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;
const DANGER = `px-3 py-1.5 rounded-md bg-red-600 text-white text-small hover:opacity-90 disabled:opacity-50 ${FOCUS}`;

/**
 * Change role / suspend / reactivate one member (spec 0011 FR-INV-07..09). Suspending needs an explicit
 * confirmation step. The last-Owner and no-escalation rules are enforced by the backend; the UI only
 * shows the stable reason. Rendered only for `platform.users.manage`.
 */
export function MemberActions({ tenantSlug, membershipId, label, status, roleId, roles, messages }: Props): React.ReactElement {
  const router = useRouter();
  const t = makeT(messages);
  const [role, setRole] = useState(roleId ?? '');
  const [confirming, setConfirming] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const opts = (doneKey: string) => ({
    onSuccess: () => { setErrorKey(null); setConfirming(false); setDone(doneKey); router.refresh(); },
    onError: (e: unknown) => { setDone(null); setConfirming(false); setErrorKey(mapMembersError(e).key); },
  });
  const changeRole = useMutation({ ...trpc.members.changeRole.mutationOptions(), ...opts('role_changed') });
  const suspend = useMutation({ ...trpc.members.suspendMember.mutationOptions(), ...opts('suspended') });
  const reactivate = useMutation({ ...trpc.members.reactivateMember.mutationOptions(), ...opts('reactivated') });
  const pending = changeRole.isPending || suspend.isPending || reactivate.isPending;
  const reset = (): void => { setErrorKey(null); setDone(null); };

  return (
    <div className="space-y-2" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('users.member.role_for', { name: label })} value={role} disabled={pending}
          onChange={(e) => { reset(); setRole(e.target.value); }}
          className={`rounded-md border border-hub-slate-300 px-2 py-1.5 text-small text-ink bg-white ${FOCUS}`}
        >
          {roleId === null && <option value="">{t('users.no_role')}</option>}
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <button
          type="button" className={BTN} disabled={pending || role === '' || role === (roleId ?? '')}
          aria-label={t('users.member.change_role_for', { name: label })}
          onClick={() => { reset(); changeRole.mutate({ tenantSlug, membershipId, roleId: role }); }}
        >{t('users.member.change_role')}</button>

        {status === 'active' && !confirming && (
          <button type="button" className={BTN} disabled={pending} aria-label={t('users.member.suspend_for', { name: label })}
            onClick={() => { reset(); setConfirming(true); }}>{t('users.member.suspend')}</button>
        )}
        {status === 'suspended' && (
          <button type="button" className={BTN} disabled={pending} aria-label={t('users.member.reactivate_for', { name: label })}
            onClick={() => { reset(); reactivate.mutate({ tenantSlug, membershipId }); }}>{t('users.member.reactivate')}</button>
        )}
      </div>

      {confirming && (
        <div role="group" aria-label={t('users.member.confirm_title')} className="rounded-md border border-red-200 bg-red-50 p-3 space-y-2">
          <p className="text-small text-ink">{t('users.member.confirm_suspend', { name: label })}</p>
          <div className="flex gap-2">
            <button type="button" autoFocus className={DANGER} disabled={pending}
              onClick={() => suspend.mutate({ tenantSlug, membershipId })}>{t('users.member.confirm')}</button>
            <button type="button" className={BTN} disabled={pending} onClick={() => setConfirming(false)}>{t('users.member.cancel')}</button>
          </div>
        </div>
      )}

      {errorKey && <p role="alert" className="text-small text-red-700">{t(`users.errors.${errorKey}`)}</p>}
      {done && <p role="status" className="text-small text-green-700">{t(`users.member.${done}`)}</p>}
    </div>
  );
}
