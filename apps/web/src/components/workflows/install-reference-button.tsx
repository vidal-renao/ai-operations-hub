'use client';

import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';

interface Props {
  tenantSlug: string;
  label: string;
}

export function InstallReferenceButton({ tenantSlug, label }: Props) {
  const router = useRouter();

  const { mutate, isPending } = useMutation({
    ...trpc.workflow.installReference.mutationOptions(),
    onSuccess(wf) {
      router.push(`/app/${tenantSlug}/ai/workflows/${wf.id}`);
    },
  });

  return (
    <button
      onClick={() => mutate({ tenantSlug })}
      disabled={isPending}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-hub-slate-100 border border-hub-slate-200 text-small font-medium text-ink hover:bg-hub-slate-200 transition-colors disabled:opacity-50"
    >
      <span aria-hidden>⚡</span>
      {isPending ? '…' : label}
    </button>
  );
}
