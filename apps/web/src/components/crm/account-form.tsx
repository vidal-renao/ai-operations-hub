'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';
import { mapMutationError } from '@/lib/crm/form-errors';
import { createAccountPayload, updateAccountPayload, ACCOUNT_FIELDS } from '@/lib/crm/form-payload';
import type { AccountFormValues } from '@/lib/crm/form-payload';
import { CrmFormShell, TextAreaField, TextField, fieldError, useCrmErrors } from './fields';

interface Props {
  tenantSlug: string;
  messages: Record<string, unknown>;
  /** Present in edit mode. */
  account?: { id: string } & AccountFormValues;
}

const EMPTY: AccountFormValues = { name: '', industry: '', website: '', phone: '', notes: '' };

export function AccountForm({ tenantSlug, messages, account }: Props): React.ReactElement {
  const router = useRouter();
  const base = `/app/${tenantSlug}/crm/accounts`;
  const [values, setValues] = useState<AccountFormValues>(account ?? EMPTY);
  const [saved, setSaved] = useState(false);
  const { errors, token, setErrors, clear } = useCrmErrors();
  const set = (k: keyof AccountFormValues) => (v: string): void => setValues((s) => ({ ...s, [k]: v }));
  const err = (f: string): string | undefined => fieldError(messages, errors, f);
  const t = (k: string): string => msg(messages, k);

  const onError = (e: unknown): void => { setSaved(false); setErrors(mapMutationError(e, ACCOUNT_FIELDS)); };
  const createM = useMutation({
    ...trpc.crm.createAccount.mutationOptions(),
    onSuccess: (a) => router.push(`${base}/${a.id}`),
    onError,
  });
  const updateM = useMutation({
    ...trpc.crm.updateAccount.mutationOptions(),
    onSuccess: () => { setSaved(true); router.refresh(); },
    onError,
  });

  function submit(): void {
    clear(); setSaved(false);
    if (account === undefined) {
      const r = createAccountPayload(values, tenantSlug);
      if (!r.ok) { setErrors({ fields: r.errors }); return; }
      createM.mutate(r.data);
    } else {
      const r = updateAccountPayload(values, tenantSlug, account.id);
      if (!r.ok) { setErrors({ fields: r.errors }); return; }
      updateM.mutate(r.data);
    }
  }

  return (
    <CrmFormShell
      messages={messages} errors={errors} errorToken={token} saved={saved}
      pending={createM.isPending || updateM.isPending}
      submitLabel={t(account ? 'accounts.form.submit_update' : 'accounts.form.submit_create')}
      onSubmit={submit} cancelHref={account ? `${base}/${account.id}` : base}
    >
      <TextField id="acc-name" label={t('accounts.fields.name')} required maxLength={200} value={values.name} onChange={set('name')} error={err('name')} />
      <TextField id="acc-industry" label={t('accounts.fields.industry')} maxLength={120} value={values.industry} onChange={set('industry')} error={err('industry')} />
      <TextField id="acc-website" label={t('accounts.fields.website')} type="url" autoComplete="url" value={values.website} onChange={set('website')} error={err('website')} hint={t('common.url_hint')} />
      <TextField id="acc-phone" label={t('accounts.fields.phone')} type="tel" autoComplete="tel" maxLength={40} value={values.phone} onChange={set('phone')} error={err('phone')} />
      <TextAreaField id="acc-notes" label={t('accounts.fields.notes')} maxLength={10000} value={values.notes} onChange={set('notes')} error={err('notes')} />
    </CrmFormShell>
  );
}
