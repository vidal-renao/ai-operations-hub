'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';
import { mapMutationError } from '@/lib/crm/form-errors';
import { createDealPayload, updateDealPayload, DEAL_FIELDS } from '@/lib/crm/form-payload';
import { DEAL_STAGES } from '@/lib/crm/schemas';
import type { DealFormValues } from '@/lib/crm/form-payload';
import { CrmFormShell, SelectField, TextField, fieldError, useCrmErrors } from './fields';
import type { Option } from './fields';

interface Props {
  tenantSlug: string;
  messages: Record<string, unknown>;
  accountOptions: readonly Option[];
  contactOptions: readonly Option[];
  /** Localized notices when the account / contact lists were truncated (bounded read). */
  accountHint?: string | undefined;
  contactHint?: string | undefined;
  /** Present in edit mode. */
  deal?: { id: string } & DealFormValues;
  defaultAccountId?: string;
}

/** Creation requires explicit stage, amount and currency: nothing is inferred (OQ-004, 2026-12-09). */
const EMPTY: DealFormValues = { title: '', accountId: '', contactId: '', stage: '', amount: '', currency: '', expectedCloseDate: '' };

/** Stage is shown only on creation; changing it on an existing deal uses the stage-only control (FR-CRM-07). */
export function DealForm({ tenantSlug, messages, accountOptions, contactOptions, accountHint, contactHint, deal, defaultAccountId }: Props): React.ReactElement {
  const router = useRouter();
  const base = `/app/${tenantSlug}/crm/deals`;
  const [values, setValues] = useState<DealFormValues>(deal ?? { ...EMPTY, accountId: defaultAccountId ?? '' });
  const stageOptions: readonly Option[] = DEAL_STAGES.map((s) => ({ value: s, label: msg(messages, `stage.${s}`) }));
  const [saved, setSaved] = useState(false);
  const { errors, token, setErrors, clear } = useCrmErrors();
  const set = (k: keyof DealFormValues) => (v: string): void => setValues((s) => ({ ...s, [k]: v }));
  const err = (f: string): string | undefined => fieldError(messages, errors, f);
  const t = (k: string): string => msg(messages, k);

  const onError = (e: unknown): void => { setSaved(false); setErrors(mapMutationError(e, DEAL_FIELDS)); };
  const createM = useMutation({
    ...trpc.crm.createDeal.mutationOptions(),
    onSuccess: (d) => router.push(`${base}/${d.id}`),
    onError,
  });
  const updateM = useMutation({
    ...trpc.crm.updateDeal.mutationOptions(),
    onSuccess: () => { setSaved(true); router.refresh(); },
    onError,
  });

  function submit(): void {
    clear(); setSaved(false);
    if (deal === undefined) {
      const r = createDealPayload(values, tenantSlug);
      if (!r.ok) { setErrors({ fields: r.errors }); return; }
      createM.mutate(r.data);
    } else {
      const r = updateDealPayload(values, tenantSlug, deal.id);
      if (!r.ok) { setErrors({ fields: r.errors }); return; }
      updateM.mutate(r.data);
    }
  }

  return (
    <CrmFormShell
      messages={messages} errors={errors} errorToken={token} saved={saved}
      pending={createM.isPending || updateM.isPending}
      submitLabel={t(deal ? 'deals.form.submit_update' : 'deals.form.submit_create')}
      onSubmit={submit} cancelHref={deal ? `${base}/${deal.id}` : base}
    >
      <TextField id="deal-title" label={t('deals.fields.title')} required maxLength={200} value={values.title} onChange={set('title')} error={err('title')} />
      <SelectField id="deal-account" label={t('deals.fields.account')} required value={values.accountId} onChange={set('accountId')} options={accountOptions} emptyLabel={t('common.select_account')} error={err('accountId')} hint={accountHint} />
      <SelectField id="deal-contact" label={t('deals.fields.contact')} value={values.contactId} onChange={set('contactId')} options={contactOptions} emptyLabel={t('deals.no_contact')} error={err('contactId')} hint={contactHint} />
      {deal === undefined && (
        <SelectField id="deal-stage" label={t('deals.fields.stage')} required value={values.stage} onChange={set('stage')} options={stageOptions} emptyLabel={t('deals.form.select_stage')} error={err('stage')} />
      )}
      <div className="flex gap-4 flex-wrap">
        <div className="flex-1 min-w-40">
          <TextField id="deal-amount" label={t('deals.fields.amount')} required inputMode="decimal" value={values.amount} onChange={set('amount')} error={err('amount')} hint={t('deals.form.amount_hint')} />
        </div>
        <div className="flex-1 min-w-40">
          <TextField id="deal-currency" label={t('deals.fields.currency')} required maxLength={3} value={values.currency} onChange={set('currency')} error={err('currency')} hint={t('deals.form.currency_hint')} />
        </div>
      </div>
      <TextField id="deal-close" label={t('deals.fields.expected_close')} type="date" value={values.expectedCloseDate} onChange={set('expectedCloseDate')} error={err('expectedCloseDate')} />
    </CrmFormShell>
  );
}
