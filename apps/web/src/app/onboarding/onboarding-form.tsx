'use client';

import { useState } from 'react';

interface Template {
  id: string;
  name: string;
  defaultModules: string[];
}

export function OnboardingForm({ templates }: { templates: Template[] }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const form = new FormData(event.currentTarget);

    try {
      const response = await fetch('/api/onboarding', {
        method: 'POST',
        body: form,
        credentials: 'same-origin',
      });
      const data = (await response.json()) as { tenantSlug?: string; error?: string };
      if (!response.ok || !data.tenantSlug) {
        setError(data.error ?? 'Could not create the organization.');
        return;
      }
      window.location.assign(`/app/${encodeURIComponent(data.tenantSlug)}/dashboard`);
    } catch {
      setError('Could not create the organization.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 space-y-5">
      <label className="block">
        <span className="font-medium text-ink">Organization name</span>
        <input name="name" minLength={2} maxLength={120} required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5" />
      </label>
      <label className="block">
        <span className="font-medium text-ink">Industry template</span>
        <select name="industry" required className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5">
          {templates.map((template) => (
            <option key={template.id} value={template.id}>{template.name}</option>
          ))}
        </select>
        <span className="mt-1 block text-small text-hub-slate-500">This selects the initial modules. You can change them later.</span>
      </label>
      <label className="block">
        <span className="font-medium text-ink">Language</span>
        <select name="locale" defaultValue="en" className="mt-1 w-full rounded-md border border-hub-slate-300 px-3 py-2.5">
          <option value="en">English</option>
          <option value="es">Español</option>
          <option value="de">Deutsch</option>
        </select>
      </label>
      {error ? <p role="alert" className="text-body text-ink">{error}</p> : null}
      <button disabled={pending} type="submit" className="w-full rounded-md bg-primary px-4 py-2.5 font-semibold text-white disabled:opacity-50">
        {pending ? 'Creating workspace…' : 'Create workspace'}
      </button>
    </form>
  );
}
