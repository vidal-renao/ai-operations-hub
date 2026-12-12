'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { makeT } from '@/lib/platform-text';
import { mapSettingsError, type SettingsError } from '@/lib/settings/form-errors';
import { TextField } from '@/components/crm/fields';

export interface SettingsView { name: string; ttlDays: number; maxPending: number; version: string }

interface Props {
  tenantSlug: string;
  settings: SettingsView;
  /** Holds platform.admin AND platform.users.manage; the router enforces it again. */
  canEditPolicy: boolean;
  /** `platform` message namespace. */
  messages: Record<string, unknown>;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';
const PRIMARY = `px-5 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;
const BTN = `px-3 py-1.5 rounded-md border border-hub-slate-300 text-small text-ink hover:bg-hub-slate-50 ${FOCUS}`;
const CARD = 'rounded-lg border border-hub-slate-200 bg-white shadow-card p-5 space-y-4';
const WHOLE = /^\d{1,4}$/;

/** Editable organisation settings (spec 0015): company name and invitation policy. The backend enforces every rule again. */
export function SettingsEditor({ tenantSlug, settings, canEditPolicy, messages }: Props): React.ReactElement {
  // Remount the forms when the server data changes (after a save or a reload) so they show the saved values.
  // The success message lives here so it survives that remount (and stays in the live region).
  const stamp = `${settings.version}|${settings.name}`;
  const [saved, setSaved] = useState<{ name: string | null; policy: string | null }>({ name: null, policy: null });
  return (
    <div className="space-y-6">
      <NameForm key={`n-${stamp}`} tenantSlug={tenantSlug} settings={settings} messages={messages} saved={saved.name} onSaved={(v) => setSaved((s) => ({ ...s, name: v }))} />
      {canEditPolicy
        ? <PolicyForm key={`p-${stamp}`} tenantSlug={tenantSlug} settings={settings} messages={messages} saved={saved.policy} onSaved={(v) => setSaved((s) => ({ ...s, policy: v }))} />
        : <PolicyReadOnly settings={settings} messages={messages} />}
    </div>
  );
}

function useFormFeedback(): {
  error: SettingsError | null; setError: (e: SettingsError | null) => void;
  alertRef: React.RefObject<HTMLDivElement | null>; formRef: React.RefObject<HTMLFormElement | null>; bump: () => void;
} {
  const [error, setError] = useState<SettingsError | null>(null);
  const [token, setToken] = useState(0);
  const alertRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (token === 0 || !error) return;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (first ?? alertRef.current)?.focus();
  }, [token, error]);
  return { error, setError, alertRef, formRef, bump: () => setToken((n) => n + 1) };
}

function ErrorAlert({ error, alertRef, t, onReload }: {
  error: SettingsError | null; alertRef: React.RefObject<HTMLDivElement | null>; t: ReturnType<typeof makeT>; onReload: () => void;
}): React.ReactElement | null {
  if (!error) return null;
  return (
    <div ref={alertRef} tabIndex={-1} role="alert" className="focus-visible:outline-none space-y-2">
      <p className="text-small text-red-700 bg-red-50 rounded-md px-3 py-2">
        {error.field ? t('settings.errors.summary') : t(`settings.errors.${error.key}`)}
      </p>
      {error.key === 'stale_settings' && <button type="button" className={BTN} onClick={onReload}>{t('settings.edit.reload')}</button>}
    </div>
  );
}

function NameForm({ tenantSlug, settings, messages, saved, onSaved }: { tenantSlug: string; settings: SettingsView; messages: Record<string, unknown>; saved: string | null; onSaved: (v: string | null) => void }): React.ReactElement {
  const t = makeT(messages);
  const router = useRouter();
  const fb = useFormFeedback();
  const [name, setName] = useState(settings.name);
  const m = useMutation({
    ...trpc.settings.updateName.mutationOptions(),
    onSuccess: () => { fb.setError(null); onSaved(t('settings.edit.name_saved')); router.refresh(); },
    onError: (e) => { onSaved(null); fb.setError(mapSettingsError(e)); fb.bump(); },
  });
  function submit(): void {
    onSaved(null);
    if (name.trim() === '') { fb.setError({ key: 'invalid_name', field: 'name' }); fb.bump(); return; }
    fb.setError(null);
    m.mutate({ tenantSlug, name, expectedName: settings.name });
  }
  return (
    <form ref={fb.formRef} noValidate aria-labelledby="org-profile-h" aria-busy={m.isPending} className={CARD}
      onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h2 id="org-profile-h" className="text-body font-semibold text-ink">{t('settings.edit.profile_title')}</h2>
      <ErrorAlert error={fb.error} alertRef={fb.alertRef} t={t} onReload={() => router.refresh()} />
      <TextField id="org-name" label={t('settings.edit.name_label')} required value={name} onChange={setName} maxLength={80}
        hint={t('settings.edit.name_hint')} error={fb.error?.field === 'name' ? t(`settings.errors.${fb.error.key}`) : undefined} />
      <div className="flex items-center gap-3">
        <button type="submit" className={PRIMARY} disabled={m.isPending}>{m.isPending ? t('settings.edit.saving') : t('settings.edit.save')}</button>
        <div role="status">{saved && <p className="text-small text-green-800">{saved}</p>}</div>
      </div>
    </form>
  );
}

function PolicyForm({ tenantSlug, settings, messages, saved, onSaved }: { tenantSlug: string; settings: SettingsView; messages: Record<string, unknown>; saved: string | null; onSaved: (v: string | null) => void }): React.ReactElement {
  const t = makeT(messages);
  const router = useRouter();
  const fb = useFormFeedback();
  const [ttl, setTtl] = useState(String(settings.ttlDays));
  const [max, setMax] = useState(String(settings.maxPending));
  const m = useMutation({
    ...trpc.settings.updateInvitationPolicy.mutationOptions(),
    onSuccess: () => { fb.setError(null); onSaved(t('settings.edit.policy_saved')); router.refresh(); },
    onError: (e) => { onSaved(null); fb.setError(mapSettingsError(e)); fb.bump(); },
  });
  function submit(): void {
    onSaved(null);
    const ttlOk = WHOLE.test(ttl.trim()) && Number(ttl) >= 1 && Number(ttl) <= 30;
    const maxOk = WHOLE.test(max.trim()) && Number(max) >= 1 && Number(max) <= 500;
    if (!ttlOk) { fb.setError({ key: 'invalid_ttl', field: 'ttlDays' }); fb.bump(); return; }
    if (!maxOk) { fb.setError({ key: 'invalid_pending', field: 'maxPending' }); fb.bump(); return; }
    fb.setError(null);
    m.mutate({ tenantSlug, ttlDays: Number(ttl), maxPending: Number(max), version: settings.version });
  }
  const fieldError = (f: 'ttlDays' | 'maxPending'): string | undefined => (fb.error?.field === f ? t(`settings.errors.${fb.error.key}`) : undefined);
  return (
    <form ref={fb.formRef} noValidate aria-labelledby="org-policy-h" aria-busy={m.isPending} className={CARD}
      onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h2 id="org-policy-h" className="text-body font-semibold text-ink">{t('settings.edit.policy_title')}</h2>
      <p className="text-small text-hub-slate-600">{t('settings.edit.policy_intro')}</p>
      <ErrorAlert error={fb.error} alertRef={fb.alertRef} t={t} onReload={() => router.refresh()} />
      <TextField id="org-ttl" label={t('settings.edit.ttl_label')} required value={ttl} onChange={setTtl} inputMode="numeric" maxLength={4}
        hint={t('settings.edit.ttl_hint')} error={fieldError('ttlDays')} />
      <TextField id="org-pending" label={t('settings.edit.pending_label')} required value={max} onChange={setMax} inputMode="numeric" maxLength={4}
        hint={t('settings.edit.pending_hint')} error={fieldError('maxPending')} />
      <div className="flex items-center gap-3">
        <button type="submit" className={PRIMARY} disabled={m.isPending}>{m.isPending ? t('settings.edit.saving') : t('settings.edit.save')}</button>
        <div role="status">{saved && <p className="text-small text-green-800">{saved}</p>}</div>
      </div>
    </form>
  );
}

function PolicyReadOnly({ settings, messages }: { settings: SettingsView; messages: Record<string, unknown> }): React.ReactElement {
  const t = makeT(messages);
  return (
    <section aria-labelledby="org-policy-h" className={CARD}>
      <h2 id="org-policy-h" className="text-body font-semibold text-ink">{t('settings.edit.policy_title')}</h2>
      <p className="text-small text-hub-slate-600">{t('settings.edit.policy_readonly')}</p>
      <p className="text-ink">{t('settings.edit.policy_current', { days: settings.ttlDays, max: settings.maxPending })}</p>
    </section>
  );
}
