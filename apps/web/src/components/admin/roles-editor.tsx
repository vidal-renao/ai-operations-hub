'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { makeT } from '@/lib/platform-text';
import { mapRolesError, type RolesError } from '@/lib/roles/form-errors';
import {
  diffPermissions, groupCatalog, i18nId, isCovered, normalizeSelection, toggleDomain, toggleKey,
} from '@/lib/roles/permission-groups';
import { TextField } from '@/components/crm/fields';

export interface RoleCard {
  id: string;
  name: string;
  permissions: string[];
  version: string;
  members: number;
  pendingInvitations: number;
  /** Computed on the server: not an Owner role and every permission is held by the actor. */
  editable: boolean;
  /** A role holding `*` (Owner): never editable. */
  protectedRole: boolean;
}

interface Props {
  tenantSlug: string;
  roles: readonly RoleCard[];
  /** Catalog keys (config/rbac.json). */
  catalog: readonly string[];
  /** Keys and `domain.*` wildcards the actor may grant (covered by their own permissions). */
  grantable: readonly string[];
  /** `platform` message namespace. */
  messages: Record<string, unknown>;
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';
const BTN = `px-3 py-1.5 rounded-md border border-hub-slate-300 text-small text-ink hover:bg-hub-slate-50 disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;
const PRIMARY = `px-5 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;

/** Lists roles and opens the create / edit form. Rendered only for `platform.users.manage`; the backend enforces every rule again. */
export function RolesEditor({ tenantSlug, roles, catalog, grantable, messages }: Props): React.ReactElement {
  const t = makeT(messages);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (notice) statusRef.current?.focus(); }, [notice]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-3">
        {open !== 'new' && (
          <button type="button" className={BTN} onClick={() => { setNotice(null); setOpen('new'); }}>{t('users.roles_ui.new')}</button>
        )}
      </div>
      <div role="status" ref={statusRef} tabIndex={-1} className="focus-visible:outline-none">{notice && <p className="text-small text-green-700">{notice}</p>}</div>

      {open === 'new' && (
        <RoleForm key="new" mode="create" tenantSlug={tenantSlug} catalog={catalog} grantable={grantable} messages={messages}
          onDone={(doneKey) => { setOpen(null); setNotice(doneKey ? t(`users.roles_ui.${doneKey}`) : null); }} />
      )}

      <ul className="grid gap-4 sm:grid-cols-2">
        {roles.map((r) => (
          <li key={r.id} className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5 sm:col-span-2 sm:[&:not(:has(form))]:col-span-1">
            {open === r.id ? (
              <RoleForm key={r.id} mode="edit" role={r} tenantSlug={tenantSlug} catalog={catalog} grantable={grantable} messages={messages}
                onDone={(doneKey) => { setOpen(null); setNotice(doneKey ? t(`users.roles_ui.${doneKey}`) : null); }} />
            ) : (
              <RoleSummary role={r} t={t} tenantSlug={tenantSlug} messages={messages} onDeleted={() => setNotice(t('users.roles_ui.deleted'))} onEdit={() => { setNotice(null); setOpen(r.id); }} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RoleSummary({ role, t, tenantSlug, messages, onEdit, onDeleted }: {
  role: RoleCard; t: ReturnType<typeof makeT>; tenantSlug: string; messages: Record<string, unknown>; onEdit: () => void; onDeleted: () => void;
}): React.ReactElement {
  const all = role.permissions.includes('*');
  return (
    <div>
      <p className="text-ink font-semibold">{role.name}</p>
      <p className="text-small text-hub-slate-600 mt-1">
        {all ? t('users.all_permissions') : role.permissions.length === 0 ? t('users.roles_ui.no_permissions') : t('users.permissions_count', { count: role.permissions.length })}
        {' · '}{t('users.roles_ui.members_count', { count: role.members })}
        {role.pendingInvitations > 0 && <>{' · '}{t('users.roles_ui.invites_count', { count: role.pendingInvitations })}</>}
      </p>
      {!all && role.permissions.length > 0 && (
        <p className="text-small text-hub-slate-600 mt-2 font-mono break-words">{role.permissions.join(' · ')}</p>
      )}
      {role.editable ? (
        <div className="mt-3 flex flex-wrap items-start gap-2">
          <button type="button" className={BTN} aria-label={t('users.roles_ui.edit_for', { name: role.name })} onClick={onEdit}>
            {t('users.roles_ui.edit')}
          </button>
          <DeleteRole role={role} tenantSlug={tenantSlug} messages={messages} onDeleted={onDeleted} />
        </div>
      ) : (
        <p className="text-small text-hub-slate-600 mt-3">{role.protectedRole ? t('users.roles_ui.protected') : t('users.roles_ui.not_editable')}</p>
      )}
    </div>
  );
}

/** Delete with confirmation. A role in use is refused here without a request; the server decides again (FR-ROL-06). */
function DeleteRole({ role, tenantSlug, messages, onDeleted }: {
  role: RoleCard; tenantSlug: string; messages: Record<string, unknown>; onDeleted: () => void;
}): React.ReactElement {
  const router = useRouter();
  const t = makeT(messages);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<RolesError | null>(null);
  const m = useMutation({
    ...trpc.roles.delete.mutationOptions(),
    onSuccess: () => { setConfirming(false); onDeleted(); router.refresh(); },
    onError: (e) => { setConfirming(false); setError(mapRolesError(e)); },
  });
  const inUse = role.members > 0 || role.pendingInvitations > 0;

  return (
    <div className="space-y-2">
      <button type="button" className={BTN} disabled={m.isPending} aria-label={t('users.roles_ui.delete_for', { name: role.name })}
        onClick={() => { setError(null); if (inUse) setError({ key: 'role_in_use' }); else setConfirming(true); }}>
        {t('users.roles_ui.delete')}
      </button>
      {error && <p role="alert" className="text-small text-red-700">{t(`users.errors.${error.key}`)}</p>}
      {confirming && (
        <div role="group" aria-label={t('users.roles_ui.delete_confirm_title')} className="rounded-md border border-red-200 bg-red-50 p-3 space-y-2">
          <p className="text-small text-ink">{t('users.roles_ui.delete_confirm', { name: role.name })}</p>
          <div className="flex gap-2">
            <button type="button" autoFocus className={PRIMARY} disabled={m.isPending}
              onClick={() => m.mutate({ tenantSlug, roleId: role.id })}>
              {m.isPending ? t('users.roles_ui.deleting') : t('users.roles_ui.delete_confirm_button')}
            </button>
            <button type="button" className={BTN} disabled={m.isPending} onClick={() => setConfirming(false)}>{t('users.roles_ui.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

interface FormProps {
  mode: 'create' | 'edit';
  role?: RoleCard;
  tenantSlug: string;
  catalog: readonly string[];
  grantable: readonly string[];
  messages: Record<string, unknown>;
  /** Called when the form closes; `doneKey` names the success message, or null when nothing was saved. */
  onDone: (doneKey: 'created' | 'updated' | null) => void;
}

function RoleForm({ mode, role, tenantSlug, catalog, grantable, messages, onDone }: FormProps): React.ReactElement {
  const router = useRouter();
  const t = makeT(messages);
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(role?.name ?? '');
  const [selected, setSelected] = useState<string[]>(role?.permissions ?? []);
  const [error, setError] = useState<RolesError | null>(null);
  const [token, setToken] = useState(0);
  const [confirming, setConfirming] = useState(false);

  const fail = (e: RolesError): void => { setError(e); setConfirming(false); setToken((n) => n + 1); };
  const create = useMutation({ ...trpc.roles.create.mutationOptions(), onSuccess: () => { router.refresh(); onDone('created'); }, onError: (e) => fail(mapRolesError(e)) });
  const update = useMutation({ ...trpc.roles.update.mutationOptions(), onSuccess: () => { router.refresh(); onDone('updated'); }, onError: (e) => fail(mapRolesError(e)) });
  const pending = create.isPending || update.isPending;

  useEffect(() => {
    if (token === 0 || !error) return;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (first ?? alertRef.current)?.focus();
  }, [token, error]);

  const groups = groupCatalog(catalog);
  const unknown = (role?.permissions ?? []).filter((k) => !k.endsWith('.*') && !catalog.includes(k));
  const canGrant = (key: string): boolean => grantable.includes(key) || (role?.permissions.includes(key) ?? false);
  const next = normalizeSelection(selected);
  const { removed } = diffPermissions(role?.permissions ?? [], next);
  const needsConfirm = mode === 'edit' && removed.length > 0 && (role?.members ?? 0) > 0;
  const label = (key: string): string => t(`users.perm.${i18nId(key)}`) || key;

  function send(): void {
    setConfirming(false);
    if (mode === 'create') { create.mutate({ tenantSlug, name, permissions: next }); return; }
    if (!role) return;
    update.mutate({ tenantSlug, roleId: role.id, name, permissions: next, version: role.version });
  }
  function submit(): void {
    if (name.trim() === '') return fail({ key: 'invalid_name', field: 'name' });
    setError(null);
    if (needsConfirm) { setConfirming(true); return; }
    send();
  }

  const nameError = error?.field === 'name' ? t(`users.errors.${error.key}`) : undefined;
  const permError = error?.field === 'permissions' ? t(`users.errors.${error.key}`) : undefined;
  const alertText = error ? (error.field ? t('users.errors.summary') : t(`users.errors.${error.key}`)) : undefined;
  const title = mode === 'create' ? t('users.roles_ui.new') : t('users.roles_ui.edit_for', { name: role?.name ?? '' });

  return (
    <form ref={formRef} noValidate aria-label={title} aria-busy={pending} className="space-y-4"
      onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h3 className="text-ink font-semibold">{title}</h3>
      {alertText && (
        <div ref={alertRef} tabIndex={-1} role="alert" className="focus-visible:outline-none space-y-2">
          <p className="text-small text-red-700 bg-red-50 rounded-md px-3 py-2">{alertText}</p>
          {error?.key === 'stale_role' && (
            <button type="button" className={BTN} onClick={() => { router.refresh(); onDone(null); }}>{t('users.roles_ui.reload')}</button>
          )}
        </div>
      )}
      <TextField id={`${role?.id ?? 'new'}-name`} label={t('users.roles_ui.name')} required value={name} onChange={setName}
        maxLength={60} hint={t('users.roles_ui.hint_name')} error={nameError} />

      <fieldset aria-describedby={permError ? `${role?.id ?? 'new'}-perm-error` : undefined} className="space-y-4">
        <legend className="text-small font-medium text-hub-slate-600 mb-1">{t('users.roles_ui.permissions')}</legend>
        {permError && <p id={`${role?.id ?? 'new'}-perm-error`} className="text-small text-red-700">{permError}</p>}
        {groups.map((g) => {
          const wildcard = `${g.domain}.*`;
          const allOn = selected.includes(wildcard);
          return (
            <fieldset key={g.domain} className="rounded-md border border-hub-slate-200 p-3 space-y-2">
              <legend className="px-1 text-small font-medium text-ink">{t(`users.domain.${g.domain}`) || g.domain}</legend>
              <Check id={`${role?.id ?? 'new'}-${i18nId(wildcard)}`} label={label(wildcard)} checked={allOn}
                disabled={!canGrant(wildcard) || pending} onChange={() => setSelected(toggleDomain(selected, g.domain))} />
              {g.keys.map((k) => (
                <Check key={k} id={`${role?.id ?? 'new'}-${i18nId(k)}`} label={label(k)} hint={k} checked={isCovered(selected, k)}
                  disabled={allOn || !canGrant(k) || pending} onChange={() => setSelected(toggleKey(selected, k))} />
              ))}
            </fieldset>
          );
        })}
        {unknown.length > 0 && (
          <fieldset className="rounded-md border border-hub-slate-200 p-3 space-y-2">
            <legend className="px-1 text-small font-medium text-ink">{t('users.roles_ui.unknown_group')}</legend>
            {unknown.map((k) => (
              <Check key={k} id={`${role?.id ?? 'new'}-x-${i18nId(k)}`} label={k} checked={selected.includes(k)}
                disabled={pending} onChange={() => setSelected(toggleKey(selected, k))} />
            ))}
          </fieldset>
        )}
      </fieldset>
      {next.length === 0 && <p className="text-small text-hub-slate-600">{t('users.roles_ui.empty_role_warning')}</p>}

      {confirming && (
        <div role="group" aria-label={t('users.roles_ui.confirm_title')} className="rounded-md border border-red-200 bg-red-50 p-3 space-y-2">
          <p className="text-small text-ink">{t('users.roles_ui.confirm_remove', { count: role?.members ?? 0, list: removed.map(label).join(', ') })}</p>
          <button type="button" autoFocus className={PRIMARY} disabled={pending} onClick={send}>{t('users.roles_ui.confirm')}</button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className={PRIMARY} disabled={pending || confirming}>
          {pending ? t('users.roles_ui.saving') : mode === 'create' ? t('users.roles_ui.create') : t('users.roles_ui.save')}
        </button>
        <button type="button" className={BTN} disabled={pending} onClick={() => onDone(null)}>{t('users.roles_ui.cancel')}</button>
      </div>
    </form>
  );
}

function Check({ id, label, hint, checked, disabled, onChange }: {
  id: string; label: string; hint?: string; checked: boolean; disabled: boolean; onChange: () => void;
}): React.ReactElement {
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={onChange}
        className={`mt-1 h-4 w-4 rounded border-hub-slate-300 ${FOCUS}`} />
      <label htmlFor={id} className="text-small text-ink">
        {label}
        {hint && <span className="block font-mono text-hub-slate-600 break-all">{hint}</span>}
      </label>
    </div>
  );
}
