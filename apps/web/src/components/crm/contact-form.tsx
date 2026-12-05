'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';
import { mapMutationError } from '@/lib/crm/form-errors';
import { createContactPayload, updateContactPayload, CONTACT_FIELDS } from '@/lib/crm/form-payload';
import type { ContactFormValues } from '@/lib/crm/form-payload';
import { CrmFormShell, SelectField, TextField, fieldError, useCrmErrors } from './fields';
import type { Option } from './fields';

interface Props {
  tenantSlug: string;
  messages: Record<string, unknown>;
  accountOptions: readonly Option[];
  /** Localized notice when the account list was truncated (bounded read). */
  accountHint?: string | undefined;
  /** Present in edit mode. */
  contact?: { id: string } & ContactFormValues;
  /** Pre-selected account for creation (e.g. coming from an account page). */
  defaultAccountId?: string;
}

const EMPTY: ContactFormValues = { firstName: '', lastName: '', email: '', phone: '', jobTitle: '', accountId: '' };

export function ContactForm({ tenantSlug, messages, accountOptions, accountHint, contact, defaultAccountId }: Props): React.ReactElement {
  const router = useRouter();
  const base = `/app/${tenantSlug}/crm/contacts`;
  const [values, setValues] = useState<ContactFormValues>(contact ?? { ...EMPTY, accountId: defaultAccountId ?? '' });
  const [saved, setSaved] = useState(false);
  const { errors, token, setErrors, clear } = useCrmErrors();
  const set = (k: keyof ContactFormValues) => (v: string): void => setValues((s) => ({ ...s, [k]: v }));
  const err = (f: string): string | undefined => fieldError(messages, errors, f);
  const t = (k: string): string => msg(messages, k);

  const onError = (e: unknown): void => { setSaved(false); setErrors(mapMutationError(e, CONTACT_FIELDS)); };
  const createM = useMutation({
    ...trpc.crm.createContact.mutationOptions(),
    onSuccess: (c) => router.push(`${base}/${c.id}`),
    onError,
  });
  const updateM = useMutation({
    ...trpc.crm.updateContact.mutationOptions(),
    onSuccess: () => { setSaved(true); router.refresh(); },
    onError,
  });

  function submit(): void {
    clear(); setSaved(false);
    if (contact === undefined) {
      const r = createContactPayload(values, tenantSlug);
      if (!r.ok) { setErrors({ fields: r.errors }); return; }
      createM.mutate(r.data);
    } else {
      const r = updateContactPayload(values, tenantSlug, contact.id);
      if (!r.ok) { setErrors({ fields: r.errors }); return; }
      updateM.mutate(r.data);
    }
  }

  return (
    <CrmFormShell
      messages={messages} errors={errors} errorToken={token} saved={saved}
      pending={createM.isPending || updateM.isPending}
      submitLabel={t(contact ? 'contacts.form.submit_update' : 'contacts.form.submit_create')}
      onSubmit={submit} cancelHref={contact ? `${base}/${contact.id}` : base}
    >
      <TextField id="con-first" label={t('contacts.fields.first_name')} required maxLength={120} autoComplete="given-name" value={values.firstName} onChange={set('firstName')} error={err('firstName')} />
      <TextField id="con-last" label={t('contacts.fields.last_name')} required maxLength={120} autoComplete="family-name" value={values.lastName} onChange={set('lastName')} error={err('lastName')} />
      <TextField id="con-email" label={t('contacts.fields.email')} type="email" maxLength={254} autoComplete="email" value={values.email} onChange={set('email')} error={err('email')} />
      <TextField id="con-phone" label={t('contacts.fields.phone')} type="tel" maxLength={40} autoComplete="tel" value={values.phone} onChange={set('phone')} error={err('phone')} />
      <TextField id="con-job" label={t('contacts.fields.job_title')} maxLength={120} value={values.jobTitle} onChange={set('jobTitle')} error={err('jobTitle')} />
      <SelectField id="con-account" label={t('contacts.fields.account')} value={values.accountId} onChange={set('accountId')} options={accountOptions} emptyLabel={t('contacts.no_account')} error={err('accountId')} hint={accountHint} />
    </CrmFormShell>
  );
}
