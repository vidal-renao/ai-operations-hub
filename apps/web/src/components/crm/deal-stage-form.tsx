'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';
import { mapMutationError } from '@/lib/crm/form-errors';
import { dealStagePayload, DEAL_STAGE_FIELDS } from '@/lib/crm/form-payload';
import { DEAL_STAGES } from '@/lib/crm/schemas';
import { SelectField, fieldError, useCrmErrors } from './fields';

interface Props {
  tenantSlug: string;
  dealId: string;
  currentStage: string;
  messages: Record<string, unknown>;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';

/** Stage-only change for a deal (FR-CRM-07). Rendered by the page only for `crm.record.manage`; the backend enforces it too. */
export function DealStageForm({ tenantSlug, dealId, currentStage, messages }: Props): React.ReactElement {
  const router = useRouter();
  const [stage, setStage] = useState<string>(currentStage);
  const [saved, setSaved] = useState(false);
  const { errors, setErrors, clear } = useCrmErrors();
  const t = (k: string): string => msg(messages, k);

  const m = useMutation({
    ...trpc.crm.updateDeal.mutationOptions(),
    onSuccess: () => { setSaved(true); router.refresh(); },
    onError: (e) => { setSaved(false); setErrors(mapMutationError(e, DEAL_STAGE_FIELDS)); },
  });

  function submit(): void {
    clear(); setSaved(false);
    const r = dealStagePayload(stage, tenantSlug, dealId);
    if (!r.ok) { setErrors({ fields: r.errors }); return; }
    m.mutate(r.data);
  }

  const options = DEAL_STAGES.map((s) => ({ value: s, label: t(`stage.${s}`) }));
  const formError = errors.form ? t(`errors.form_${errors.form}`) : undefined;

  return (
    <form noValidate className="space-y-3" aria-busy={m.isPending} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <SelectField
        id="deal-stage" label={t('deals.stage_form.label')} value={stage} onChange={setStage}
        options={options} emptyLabel={t('common.select_stage')} error={fieldError(messages, errors, 'stage')}
      />
      <div role="alert">{formError && <p className="text-small text-red-600 bg-red-50 rounded-md px-3 py-2">{formError}</p>}</div>
      <div role="status">{saved && !formError && <p className="text-small text-success">{t('deals.stage_form.saved')}</p>}</div>
      <button
        type="submit" disabled={m.isPending}
        className={`px-5 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity ${FOCUS}`}
      >
        {m.isPending ? t('common.saving') : t('deals.stage_form.submit')}
      </button>
    </form>
  );
}
