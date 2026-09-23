'use client';

import { useState } from 'react';
import type { Locale } from '@/lib/locale';

const NAMES: Record<Locale, string> = { en: 'EN', es: 'ES', de: 'DE' };

export function LocaleSwitcher({ locale, label = 'Language' }: { locale: Locale; label?: string }) {
  const [pending, setPending] = useState(false);

  async function change(next: Locale) {
    if (next === locale) return;
    setPending(true);
    try {
      const response = await fetch('/api/preferences/locale', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale: next }),
        credentials: 'same-origin',
      });
      if (response.ok) window.location.reload();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex gap-1" aria-label={label}>
      {(Object.keys(NAMES) as Locale[]).map((value) => (
        <button
          key={value}
          type="button"
          disabled={pending}
          onClick={() => void change(value)}
          aria-pressed={value === locale}
          className={[
            'rounded px-2 py-1 text-small font-medium transition-colors',
            value === locale ? 'bg-sidebar-active text-white' : 'text-hub-slate-400 hover:text-white',
          ].join(' ')}
        >
          {NAMES[value]}
        </button>
      ))}
    </div>
  );
}
