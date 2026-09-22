'use client';

import { useState } from 'react';

const SCOPES = [
  ['tickets:read', 'Read ITSM tickets'],
  ['tickets:write', 'Create ITSM tickets'],
  ['search:read', 'Use tenant search'],
] as const;

interface KeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  status: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export function ApiKeyManager({ tenantSlug, keys }: { tenantSlug: string; keys: KeyRow[] }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(''); setSecret(null);
    const form = new FormData(event.currentTarget);
    const response = await fetch('/api/admin/api-keys', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({
        tenantSlug,
        name: String(form.get('name') ?? ''),
        scopes: form.getAll('scopes').map(String),
      }),
    });
    const data = await response.json() as { secret?: string; error?: string };
    setPending(false);
    if (!response.ok || !data.secret) { setError(data.error ?? 'Key creation failed'); return; }
    setSecret(data.secret);
    event.currentTarget.reset();
  }

  async function revoke(id: string) {
    if (!window.confirm('Revoke this API key? Existing clients will stop working.')) return;
    setPending(true); setError('');
    const response = await fetch('/api/admin/api-keys', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ tenantSlug, id }),
    });
    setPending(false);
    if (!response.ok) { setError('Could not revoke key.'); return; }
    window.location.reload();
  }

  return (
    <div className="space-y-6">
      {secret ? (
        <div role="status" className="rounded-xl border border-primary/30 bg-primary-bg p-5">
          <h2 className="font-semibold text-ink">Copy this key now</h2>
          <p className="mt-1 text-small text-hub-slate-600">It will never be shown again.</p>
          <code className="mt-3 block overflow-x-auto rounded-md bg-ink px-3 py-3 text-small text-white">{secret}</code>
        </div>
      ) : null}
      {error ? <p role="alert" className="rounded-md bg-hub-slate-100 px-3 py-2 text-ink">{error}</p> : null}

      <form onSubmit={create} className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
        <h2 className="text-subhead font-semibold text-ink">Create API key</h2>
        <label className="mt-4 block"><span className="text-small font-medium">Name</span><input name="name" required minLength={2} maxLength={100} placeholder="Production integration" className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
        <fieldset className="mt-4"><legend className="text-small font-medium">Scopes</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">
          {SCOPES.map(([scope, label]) => <label key={scope} className="flex gap-2 text-small"><input type="checkbox" name="scopes" value={scope} /> <span>{label} <code className="text-hub-slate-500">{scope}</code></span></label>)}
        </div></fieldset>
        <button disabled={pending} className="mt-5 rounded-md bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50">{pending ? 'Creating…' : 'Create key'}</button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-hub-slate-200 bg-white shadow-card">
        <table className="min-w-full text-body">
          <thead className="bg-hub-slate-100 text-left text-small uppercase tracking-wide text-hub-slate-600"><tr><th className="p-3">Name</th><th className="p-3">Prefix</th><th className="p-3">Scopes</th><th className="p-3">Last used</th><th className="p-3">Status</th><th className="p-3"></th></tr></thead>
          <tbody className="divide-y divide-hub-slate-200">{keys.map((key) => <tr key={key.id}>
            <td className="p-3 font-medium">{key.name}</td><td className="p-3"><code>{key.keyPrefix}…</code></td>
            <td className="p-3 text-small">{key.scopes.join(', ')}</td><td className="p-3 text-small">{key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : 'Never'}</td>
            <td className="p-3">{key.status}</td><td className="p-3">{key.status === 'active' ? <button type="button" onClick={() => void revoke(key.id)} className="text-small font-medium text-hub-slate-600 hover:text-ink">Revoke</button> : null}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
