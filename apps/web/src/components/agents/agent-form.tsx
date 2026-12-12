'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';

const MODELS = [
  { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5 (fast, cheap)' },
  { id: 'claude-sonnet-4-6',         label: 'Claude Sonnet 4.6 (balanced)' },
  { id: 'claude-opus-4-8',           label: 'Claude Opus 4.8 (most capable)' },
] as const;

export interface AgentInitial {
  id:           string;
  name:         string;
  specialty:    string | null;
  objective:    string | null;
  model:        string;
  systemPrompt: string | null;
  tools:        unknown;
  permissions:  string[];
  channels:     unknown;
}

interface Props {
  tenantSlug: string;
  messages:   Record<string, unknown>;
  agent?:     AgentInitial;
}

function toolsToText(tools: unknown): string {
  if (!Array.isArray(tools)) return '';
  return tools
    .map((tItem) => {
      const o = tItem as { name?: string; requiredPermission?: string };
      return o.name && o.requiredPermission ? `${o.name}|${o.requiredPermission}` : '';
    })
    .filter(Boolean)
    .join('\n');
}

function parseTools(text: string): Array<{ name: string; requiredPermission: string }> {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, requiredPermission] = line.split('|').map((s) => s.trim());
      return { name: name ?? '', requiredPermission: requiredPermission ?? '' };
    })
    .filter((tItem) => tItem.name && tItem.requiredPermission);
}

const csv = (s: string): string[] => s.split(',').map((x) => x.trim()).filter(Boolean);

export function AgentForm({ tenantSlug, messages, agent }: Props): React.ReactElement {
  const t = (k: string): string => msg(messages, `form.${k}`);
  const router = useRouter();
  const base = `/app/${tenantSlug}/ai/agents`;
  const isEdit = agent !== undefined;

  const [name, setName] = useState(agent?.name ?? '');
  const [specialty, setSpecialty] = useState(agent?.specialty ?? '');
  const [objective, setObjective] = useState(agent?.objective ?? '');
  const [model, setModel] = useState(agent?.model ?? MODELS[0].id);
  const [systemPrompt, setSystemPrompt] = useState(agent?.systemPrompt ?? '');
  const [toolsText, setToolsText] = useState(toolsToText(agent?.tools));
  const [permissionsText, setPermissionsText] = useState((agent?.permissions ?? []).join(', '));
  const [channelsText, setChannelsText] = useState(
    Array.isArray(agent?.channels) ? (agent!.channels as string[]).join(', ') : '',
  );
  const [error, setError] = useState<string | null>(null);

  const createM = useMutation({
    ...trpc.agent.create.mutationOptions(),
    onSuccess: (a) => router.push(`${base}/${a.id}`),
    onError: (e) => setError(e.message),
  });
  const updateM = useMutation({
    ...trpc.agent.update.mutationOptions(),
    onSuccess: () => { setError(null); router.refresh(); },
    onError: (e) => setError(e.message),
  });
  const archiveM = useMutation({
    ...trpc.agent.archive.mutationOptions(),
    onSuccess: () => router.push(base),
    onError: (e) => setError(e.message),
  });

  const pending = createM.isPending || updateM.isPending || archiveM.isPending;

  function submit(e: React.FormEvent): void {
    e.preventDefault();
    setError(null);
    const payload = {
      tenantSlug,
      name: name.trim(),
      specialty: specialty.trim() || undefined,
      objective: objective.trim() || undefined,
      model: model as (typeof MODELS)[number]['id'],
      systemPrompt: systemPrompt.trim() || undefined,
      tools: parseTools(toolsText),
      permissions: csv(permissionsText),
      channels: csv(channelsText),
    };
    if (isEdit) updateM.mutate({ ...payload, id: agent.id });
    else createM.mutate(payload);
  }

  const field = 'w-full px-3 py-2 rounded-md border border-hub-slate-200 text-body text-ink bg-white focus:outline-none focus:ring-1 focus:ring-ai';
  const label = 'block text-small font-semibold text-hub-slate-600 mb-1';

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-5">
      <div>
        <label className={label} htmlFor="ag-name">{t('name')}</label>
        <input id="ag-name" className={field} value={name} onChange={(e) => setName(e.target.value)}
          placeholder={t('name_ph')} required maxLength={255} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="ag-spec">{t('specialty')}</label>
          <input id="ag-spec" className={field} value={specialty} onChange={(e) => setSpecialty(e.target.value)}
            placeholder={t('specialty_ph')} maxLength={255} />
        </div>
        <div>
          <label className={label} htmlFor="ag-model">{t('model')}</label>
          <select id="ag-model" className={field} value={model} onChange={(e) => setModel(e.target.value)}>
            {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className={label} htmlFor="ag-obj">{t('objective')}</label>
        <textarea id="ag-obj" className={field} value={objective} onChange={(e) => setObjective(e.target.value)}
          placeholder={t('objective_ph')} rows={2} maxLength={2000} />
      </div>

      <div>
        <label className={label} htmlFor="ag-sys">{t('system_prompt')}</label>
        <textarea id="ag-sys" className={field} value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)}
          placeholder={t('system_prompt_ph')} rows={3} maxLength={8000} />
      </div>

      <div>
        <label className={label} htmlFor="ag-perms">{t('permissions')}</label>
        <input id="ag-perms" className={field} value={permissionsText} onChange={(e) => setPermissionsText(e.target.value)}
          placeholder="itsm.ticket.create, itsm.ticket.close" />
        <p className="text-small text-hub-slate-600 mt-1">{t('permissions_hint')}</p>
      </div>

      <div>
        <label className={label} htmlFor="ag-tools">{t('tools')}</label>
        <textarea id="ag-tools" className={`${field} font-mono text-small`} value={toolsText}
          onChange={(e) => setToolsText(e.target.value)} rows={3}
          placeholder="itsm.create_ticket|itsm.ticket.create" spellCheck={false} />
        <p className="text-small text-hub-slate-600 mt-1">{t('tools_hint')}</p>
      </div>

      <div>
        <label className={label} htmlFor="ag-ch">{t('channels')}</label>
        <input id="ag-ch" className={field} value={channelsText} onChange={(e) => setChannelsText(e.target.value)}
          placeholder="web" />
        <p className="text-small text-hub-slate-600 mt-1">{t('channels_hint')}</p>
      </div>

      {error && <p className="text-small text-red-700" role="alert">{t('error')} — {error}</p>}

      <div className="flex items-center gap-4 pt-2">
        <button type="submit" disabled={pending}
          className="rounded-md bg-ai-strong px-5 py-2.5 text-white text-body font-semibold hover:opacity-90 disabled:opacity-50">
          {pending ? '…' : isEdit ? t('save') : t('create')}
        </button>
        <a href={base} className="text-hub-slate-600 hover:underline text-body">{t('cancel')}</a>
        {isEdit && (
          <button type="button" onClick={() => archiveM.mutate({ tenantSlug, id: agent.id })} disabled={pending}
            className="ml-auto text-warning hover:underline text-body">
            {t('archive')}
          </button>
        )}
      </div>
    </form>
  );
}
