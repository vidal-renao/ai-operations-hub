'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';

type AssetStatus = 'active' | 'inactive' | 'maintenance' | 'retired';

export interface ManagedAsset {
  id: string;
  name: string;
  type: string;
  serialNumber: string | null;
  status: string;
  assignedTo: string | null;
  clientId: string | null;
  attributes: unknown;
}

interface Props {
  tenantSlug: string;
  assets: ManagedAsset[];
  messages: Record<string, unknown>;
}

const STATUSES: AssetStatus[] = ['active', 'inactive', 'maintenance', 'retired'];

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function AssetManager({ tenantSlug, assets, messages }: Props) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = assets.find((asset) => asset.id === selectedId) ?? null;
  const [name, setName] = useState('');
  const [type, setType] = useState('device');
  const [serialNumber, setSerialNumber] = useState('');
  const [status, setStatus] = useState<AssetStatus>('active');
  const [assignedTo, setAssignedTo] = useState('');
  const [clientId, setClientId] = useState('');
  const [attributes, setAttributes] = useState('{}');
  const [error, setError] = useState('');

  useEffect(() => {
    setName(selected?.name ?? '');
    setType(selected?.type ?? 'device');
    setSerialNumber(selected?.serialNumber ?? '');
    setStatus((selected?.status as AssetStatus) ?? 'active');
    setAssignedTo(selected?.assignedTo ?? '');
    setClientId(selected?.clientId ?? '');
    setAttributes(JSON.stringify(asObject(selected?.attributes), null, 2));
    setError('');
  }, [selected]);

  const createMutation = useMutation({
    ...trpc.itsm.createAsset.mutationOptions(),
    onSuccess: () => { setSelectedId(null); router.refresh(); },
    onError: () => setError(msg(messages, 'errors.create_failed')),
  });
  const updateMutation = useMutation({
    ...trpc.itsm.updateAsset.mutationOptions(),
    onSuccess: () => { setSelectedId(null); router.refresh(); },
    onError: () => setError(msg(messages, 'errors.update_failed')),
  });

  function nullable(value: string): string | null {
    const clean = value.trim();
    return clean ? clean : null;
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    let parsed: Record<string, unknown>;
    try {
      parsed = asObject(JSON.parse(attributes));
      if (JSON.stringify(parsed) !== JSON.stringify(JSON.parse(attributes))) throw new Error('not object');
    } catch {
      setError(msg(messages, 'errors.invalid_json'));
      return;
    }

    const payload = {
      tenantSlug,
      name: name.trim(),
      type: type.trim(),
      serialNumber: nullable(serialNumber),
      status,
      assignedTo: nullable(assignedTo),
      clientId: nullable(clientId),
      attributes: parsed,
    };
    if (selected) updateMutation.mutate({ ...payload, id: selected.id });
    else createMutation.mutate(payload);
  }

  const pending = createMutation.isPending || updateMutation.isPending;
  const inputClass = 'mt-1 w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40';

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(20rem,0.8fr)]">
      <section aria-labelledby="asset-list-title" className="min-w-0">
        <h2 id="asset-list-title" className="sr-only">{msg(messages, 'list')}</h2>
        {assets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hub-slate-300 bg-white px-6 py-14 text-center text-hub-slate-600">{msg(messages, 'empty')}</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-hub-slate-200 bg-white shadow-card">
            <table className="w-full text-left text-body">
              <thead className="bg-hub-slate-100 text-small uppercase tracking-wide text-hub-slate-600">
                <tr><th className="px-4 py-3">{msg(messages, 'fields.name')}</th><th className="px-4 py-3">{msg(messages, 'fields.type')}</th><th className="px-4 py-3">{msg(messages, 'fields.status')}</th><th className="px-4 py-3"><span className="sr-only">{msg(messages, 'edit')}</span></th></tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {assets.map((asset) => (
                  <tr key={asset.id} className={selectedId === asset.id ? 'bg-primary-bg' : 'hover:bg-hub-slate-100/60'}>
                    <td className="px-4 py-3"><p className="font-medium text-ink">{asset.name}</p><p className="text-small text-hub-slate-500">{asset.serialNumber ?? '—'}</p></td>
                    <td className="px-4 py-3 text-hub-slate-600">{asset.type}</td>
                    <td className="px-4 py-3"><span className="rounded-pill bg-hub-slate-100 px-2 py-1 text-small text-hub-slate-600">{msg(messages, `status.${asset.status}`)}</span></td>
                    <td className="px-4 py-3 text-right"><button type="button" onClick={() => setSelectedId(asset.id)} className="font-medium text-primary hover:underline">{msg(messages, 'edit')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="self-start rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card" aria-labelledby="asset-form-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="asset-form-title" className="text-subhead font-semibold text-ink">{msg(messages, selected ? 'edit_title' : 'new_title')}</h2>
          {selected ? <button type="button" onClick={() => setSelectedId(null)} className="text-small text-hub-slate-600 hover:text-ink">{msg(messages, 'new')}</button> : null}
        </div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-small text-red-700">{error}</p> : null}
          <label className="block"><span className="text-small font-medium text-hub-slate-600">{msg(messages, 'fields.name')} *</span><input required value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></label>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <label className="block"><span className="text-small font-medium text-hub-slate-600">{msg(messages, 'fields.type')} *</span><input required value={type} onChange={(event) => setType(event.target.value)} className={inputClass} /></label>
            <label className="block"><span className="text-small font-medium text-hub-slate-600">{msg(messages, 'fields.status')}</span><select value={status} onChange={(event) => setStatus(event.target.value as AssetStatus)} className={inputClass}>{STATUSES.map((value) => <option key={value} value={value}>{msg(messages, `status.${value}`)}</option>)}</select></label>
          </div>
          <label className="block"><span className="text-small font-medium text-hub-slate-600">{msg(messages, 'fields.serial')}</span><input value={serialNumber} onChange={(event) => setSerialNumber(event.target.value)} className={inputClass} /></label>
          <label className="block"><span className="text-small font-medium text-hub-slate-600">{msg(messages, 'fields.assigned_to')}</span><input value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} className={inputClass} /></label>
          <label className="block"><span className="text-small font-medium text-hub-slate-600">{msg(messages, 'fields.client')}</span><input value={clientId} onChange={(event) => setClientId(event.target.value)} className={inputClass} /></label>
          <label className="block"><span className="text-small font-medium text-hub-slate-600">{msg(messages, 'fields.attributes')}</span><textarea rows={5} value={attributes} onChange={(event) => setAttributes(event.target.value)} className={`${inputClass} font-mono text-small`} /><span className="mt-1 block text-small text-hub-slate-500">{msg(messages, 'attributes_hint')}</span></label>
          <div className="flex gap-3"><button type="submit" disabled={pending || !name.trim() || !type.trim()} className="rounded-md bg-primary px-4 py-2 font-medium text-white disabled:opacity-50">{pending ? msg(messages, 'saving') : msg(messages, selected ? 'save' : 'create')}</button>{selected ? <button type="button" onClick={() => setSelectedId(null)} className="rounded-md border border-hub-slate-300 px-4 py-2 text-hub-slate-600">{msg(messages, 'cancel')}</button> : null}</div>
        </form>
      </section>
    </div>
  );
}
