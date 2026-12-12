'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';

interface Props {
  tenantSlug: string;
  ticketId:   string;
  label:      string;
  successLabel: string;
  errorLabel:   string;
}

export function SummarizeButton({ tenantSlug, ticketId, label, successLabel, errorLabel }: Props) {
  const [done, setDone] = useState(false);

  const { mutate, isPending, isError } = useMutation({
    ...trpc.copilot.summarize.mutationOptions(),
    onSuccess() { setDone(true); },
  });

  function handleClick() {
    setDone(false);
    mutate({ tenantSlug, ticketId });
  }

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={handleClick}
        disabled={isPending}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-hub-slate-100 border border-hub-slate-200 text-small font-medium text-ink hover:bg-hub-slate-200 transition-colors disabled:opacity-50"
        aria-label={label}
      >
        <span aria-hidden>✦</span>
        {isPending ? '…' : label}
      </button>
      {done && (
        <span className="text-small text-green-800" role="status" aria-live="polite">
          {successLabel}
        </span>
      )}
      {isError && (
        <span className="text-small text-red-700" role="alert">
          {errorLabel}
        </span>
      )}
    </div>
  );
}
