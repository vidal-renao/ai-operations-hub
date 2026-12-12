'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';
import { mapMutationError } from '@/lib/crm/form-errors';
import { dealStagePayload, DEAL_STAGE_FIELDS, isStageUnchanged, shouldKeepSaved } from '@/lib/crm/form-payload';
import { DEAL_STAGES } from '@/lib/crm/schemas';
import { SelectField, fieldError, useCrmErrors } from './fields';

interface Props {
  tenantSlug: string;
  dealId: string;
  currentStage: (typeof DEAL_STAGES)[number];
  messages: Record<string, unknown>;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';

/**
 * Stage-only change for a deal (FR-CRM-07). Rendered by the page only for `crm.record.manage`; the backend enforces it too.
 * It stays mounted across `router.refresh()`: when `currentStage` changes, the local stage is resynchronised
 * (derived state during render) and the "saved" status survives only if the new value is the one we just submitted.
 */
export function DealStageForm({ tenantSlug, dealId, currentStage, messages }: Props): React.ReactElement {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<string>(currentStage);
  const [saved, setSaved] = useState(false);
  const [seenProp, setSeenProp] = useState<string>(currentStage);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const { errors, token, setErrors, clear } = useCrmErrors();
  const t = (k: string): string => msg(messages, k);
  const unchanged = isStageUnchanged(stage, currentStage);

  // Derived state: resync with the server value without remounting (a remount would lose the saved status).
  if (currentStage !== seenProp) {
    const keep = shouldKeepSaved(seenProp, currentStage, submitted);
    setSeenProp(currentStage);
    setStage(currentStage);
    setSubmitted(null);
    if (!keep) { setSaved(false); clear(); }
  }

  const m = useMutation({
    ...trpc.crm.updateDeal.mutationOptions(),
    onSuccess: () => { setSaved(true); router.refresh(); },
    onError: (e) => { setSaved(false); setSubmitted(null); setErrors(mapMutationError(e, DEAL_STAGE_FIELDS)); },
  });

  const hasErrors = Object.keys(errors.fields).length > 0 || errors.form !== undefined;

  // Same focus behaviour as CrmFormShell: first invalid control, else the alert container.
  useEffect(() => {
    if (token === 0 || !hasErrors) return;
    const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (firstInvalid ?? alertRef.current)?.focus();
  }, [token, hasErrors]);

  function submit(): void {
    if (isStageUnchanged(stage, currentStage)) return;
    clear(); setSaved(false); setSubmitted(null);
    const r = dealStagePayload(stage, tenantSlug, dealId);
    if (!r.ok) { setErrors({ fields: r.errors }); return; }
    setSubmitted(stage);
    m.mutate(r.data);
  }

  function onStageChange(next: string): void {
    setSaved(false); clear(); setSubmitted(null);
    setStage(next);
  }

  const options = DEAL_STAGES.map((s) => ({ value: s, label: t(`stage.${s}`) }));
  const alertText = errors.form ? t(`errors.form_${errors.form}`) : hasErrors ? t('errors.summary') : undefined;

  return (
    <form ref={formRef} noValidate className="space-y-3" aria-busy={m.isPending} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div ref={alertRef} tabIndex={-1} role="alert" className="focus-visible:outline-none">
        {alertText && <p className="text-small text-red-700 bg-red-50 rounded-md px-3 py-2">{alertText}</p>}
      </div>
      <div role="status">{saved && !hasErrors && <p className="text-small text-green-800">{t('deals.stage_form.saved')}</p>}</div>
      <SelectField
        id="deal-stage" label={t('deals.stage_form.label')} required value={stage} onChange={onStageChange}
        options={options} error={fieldError(messages, errors, 'stage')}
      />
      <button
        type="submit" disabled={m.isPending || unchanged}
        className={`px-5 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity ${FOCUS}`}
      >
        {m.isPending ? t('common.saving') : t('deals.stage_form.submit')}
      </button>
    </form>
  );
}
