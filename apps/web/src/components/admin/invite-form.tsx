'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { makeT } from '@/lib/platform-text';
import { mapMembersError, type MembersError } from '@/lib/members/form-errors';
import { SelectField, TextField } from '@/components/crm/fields';

interface Props {
  tenantSlug: string;
  roles: readonly { id: string; name: string }[];
  /** `platform` message namespace. */
  messages: Record<string, unknown>;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';
const BTN = `px-5 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity ${FOCUS}`;

/**
 * Creates an invitation (spec 0011, OQ-022 C): no email is sent; the admin shares the sign-in link.
 * Rendered only for `platform.users.manage`; the backend enforces it and every privilege rule again.
 */
export function InviteForm({ tenantSlug, roles, messages }: Props): React.ReactElement {
  const router = useRouter();
  const t = makeT(messages);
  const alertRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [tid, setTid] = useState('');
  const [error, setError] = useState<MembersError | null>(null);
  const [token, setToken] = useState(0);
  const [loginUrl, setLoginUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);

  const fail = (e: MembersError): void => { setError(e); setLoginUrl(null); setToken((n) => n + 1); };

  const m = useMutation({
    ...trpc.members.invite.mutationOptions(),
    onSuccess: () => {
      setLoginUrl(`${window.location.origin}/login`);
      setCopied(null); setError(null);
      setEmail(''); setRoleId(''); setTid('');
      router.refresh();
    },
    onError: (e) => fail(mapMembersError(e)),
  });

  // Same focus behaviour as the CRM forms: first invalid control, else the alert container.
  useEffect(() => {
    if (token === 0 || !error) return;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (first ?? alertRef.current)?.focus();
  }, [token, error]);

  function submit(): void {
    setLoginUrl(null);
    if (email.trim() === '') return fail({ key: 'invalid_email', field: 'email' });
    if (roleId === '') return fail({ key: 'invalid_role', field: 'roleId' });
    setError(null);
    const tidTrim = tid.trim();
    m.mutate({ tenantSlug, email, roleId, ...(tidTrim !== '' ? { expectedEntraTid: tidTrim } : {}) });
  }

  async function copy(): Promise<void> {
    if (!loginUrl) return;
    try { await navigator.clipboard.writeText(loginUrl); setCopied('ok'); } catch { setCopied('fail'); }
  }

  const fieldErr = (f: 'email' | 'roleId' | 'expectedEntraTid'): string | undefined =>
    error?.field === f ? t(`users.errors.${error.key}`) : undefined;
  const alertText = error ? (error.field ? t('users.errors.summary') : t(`users.errors.${error.key}`)) : undefined;

  return (
    <form ref={formRef} noValidate aria-busy={m.isPending} aria-labelledby="invite-h" className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5 space-y-4"
      onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div>
        <h3 id="invite-h" className="text-ink font-semibold">{t('users.invite.title')}</h3>
        <p className="text-small text-hub-slate-600 mt-1">{t('users.invite.intro')}</p>
      </div>
      {/* Rendered only on error, so the page has no role=alert on load (platform E2E contract). */}
      {alertText && (
        <div ref={alertRef} tabIndex={-1} role="alert" className="focus-visible:outline-none">
          <p className="text-small text-red-700 bg-red-50 rounded-md px-3 py-2">{alertText}</p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id="invite-email" label={t('users.invite.email')} required type="email" autoComplete="off" value={email}
          onChange={setEmail} maxLength={254} error={fieldErr('email')} />
        <SelectField id="invite-role" label={t('users.invite.role')} required value={roleId} onChange={setRoleId}
          options={roles.map((r) => ({ value: r.id, label: r.name }))} emptyLabel={t('users.invite.role_placeholder')} error={fieldErr('roleId')} />
      </div>
      <TextField id="invite-tid" label={t('users.invite.tid')} hint={t('users.invite.tid_hint')} value={tid} onChange={setTid}
        maxLength={36} error={fieldErr('expectedEntraTid')} />
      <button type="submit" disabled={m.isPending} className={BTN}>{m.isPending ? t('users.invite.saving') : t('users.invite.submit')}</button>

      <div role="status">
        {loginUrl && (
          <div className="rounded-md bg-hub-slate-50 border border-hub-slate-200 p-3 space-y-2">
            <p className="text-small text-green-700">{t('users.invite.created')}</p>
            <p className="text-small text-hub-slate-600">{t('users.invite.login_link')}:</p>
            <p className="font-mono text-small text-ink break-all select-all">{loginUrl}</p>
            <button type="button" onClick={() => { void copy(); }} className={`px-3 py-1.5 rounded-md border border-hub-slate-300 text-small text-ink hover:bg-white ${FOCUS}`}>
              {t('users.invite.copy')}
            </button>
            {copied === 'ok' && <p className="text-small text-green-700">{t('users.invite.copied')}</p>}
            {copied === 'fail' && <p className="text-small text-red-700">{t('users.invite.copy_failed')}</p>}
          </div>
        )}
      </div>
    </form>
  );
}
