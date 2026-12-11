'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { makeT } from '@/lib/platform-text';
import { mapMembersError } from '@/lib/members/form-errors';

interface Props {
  tenantSlug: string;
  invitationId: string;
  email: string;
  /** `platform` message namespace. */
  messages: Record<string, unknown>;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';

/** Revokes a pending invitation. The accessible name includes the email so a list of identical buttons is distinguishable. */
export function RevokeInvitationButton({ tenantSlug, invitationId, email, messages }: Props): React.ReactElement {
  const router = useRouter();
  const t = makeT(messages);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const m = useMutation({
    ...trpc.members.revokeInvitation.mutationOptions(),
    onSuccess: () => { setErrorKey(null); router.refresh(); },
    onError: (e) => setErrorKey(mapMembersError(e).key),
  });

  return (
    <div>
      <button
        type="button" disabled={m.isPending} aria-label={t('users.inv.revoke_for', { email })}
        onClick={() => { setErrorKey(null); m.mutate({ tenantSlug, invitationId }); }}
        className={`px-3 py-1.5 rounded-md border border-hub-slate-300 text-small text-ink hover:bg-hub-slate-50 disabled:opacity-50 ${FOCUS}`}
      >
        {m.isPending ? t('users.inv.revoking') : t('users.inv.revoke')}
      </button>
      {errorKey && <p role="alert" className="text-small text-red-600 mt-1">{t(`users.errors.${errorKey}`)}</p>}
    </div>
  );
}
