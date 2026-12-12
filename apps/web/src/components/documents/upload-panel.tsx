'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';

interface Props {
  tenantSlug: string;
  messages:   Record<string, unknown>;
  /** Whitelist published by the server — the picker mirrors the real boundary. */
  accept:     string;
}

type Phase = 'idle' | 'uploading' | 'done' | 'error';

export function UploadPanel({ tenantSlug, messages, accept }: Props): React.ReactElement {
  const t = (k: string): string => msg(messages, k);
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);

  const createUrlM = useMutation(trpc.document.createUploadUrl.mutationOptions());
  const confirmM   = useMutation(trpc.document.confirmUpload.mutationOptions());

  async function handleFile(file: File): Promise<void> {
    setPhase('uploading');
    setError(null);
    try {
      const { documentId, uploadUrl } = await createUrlM.mutateAsync({
        tenantSlug, filename: file.name, mime: file.type, sizeBytes: file.size,
      });

      // Direct browser → Storage (ADR-004): bytes never touch our server.
      const put = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!put.ok) throw new Error(`storage upload failed (${put.status})`);

      await confirmM.mutateAsync({
        tenantSlug, documentId, filename: file.name, mime: file.type, sizeBytes: file.size,
      });

      setPhase('done');
      router.refresh();
    } catch (err) {
      setPhase('error');
      setError(err instanceof Error ? err.message : 'upload failed');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <label
          className="rounded-md bg-ai-strong px-4 py-2 text-white text-body font-semibold hover:opacity-90 cursor-pointer"
          aria-disabled={phase === 'uploading'}
        >
          {phase === 'uploading' ? t('uploading') : t('upload')}
          <input
            ref={fileRef}
            type="file"
            accept={accept}
            className="sr-only"
            disabled={phase === 'uploading'}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => router.refresh()}
          className="rounded-md border border-hub-slate-200 px-3 py-2 text-body text-hub-slate-600 hover:border-ai"
        >
          {t('refresh')}
        </button>
        <p className="text-small text-hub-slate-600">{t('limits')}</p>
      </div>

      {phase === 'done' && (
        <p className="mt-3 text-small text-primary" role="status">{t('uploaded_ok')}</p>
      )}
      {phase === 'error' && (
        <p className="mt-3 text-small text-warning" role="alert">
          {t('upload_failed')}{error ? ` — ${error}` : ''}
        </p>
      )}
    </div>
  );
}
