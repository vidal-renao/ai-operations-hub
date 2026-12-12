'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';

export interface DocumentRowData {
  id:        string;
  filename:  string;
  mime:      string;
  sizeBytes: number;
  docType:   string | null;
  status:    string;
  error:     string | null;
  extracted: unknown;
  createdAt: string;
}

interface Props {
  tenantSlug: string;
  messages:   Record<string, unknown>;
  doc:        DocumentRowData;
  /** Holds docs.manage: shows «reprocess». The router enforces it again. */
  canManage:  boolean;
}

const STATUS_STYLES: Record<string, string> = {
  uploaded:   'bg-hub-slate-100 text-hub-slate-500',
  extracting: 'bg-ai-bg text-ai',
  indexed:    'bg-primary-bg text-primary',
  failed:     'bg-warning-bg text-warning',
};

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

interface ExtractedView {
  summary?:  string;
  entities?: string[];
  chunks?:   number;
}

function extractedView(extracted: unknown): ExtractedView {
  if (typeof extracted !== 'object' || extracted === null) return {};
  const e = extracted as Record<string, unknown>;
  return {
    ...(typeof e['summary'] === 'string' ? { summary: e['summary'] } : {}),
    ...(Array.isArray(e['entities']) ? { entities: e['entities'].filter((x): x is string => typeof x === 'string') } : {}),
    ...(typeof e['chunks'] === 'number' ? { chunks: e['chunks'] } : {}),
  };
}

export function DocumentRow({ tenantSlug, messages, doc, canManage }: Props): React.ReactElement {
  const t = (k: string): string => msg(messages, k);
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const downloadM = useMutation({
    ...trpc.document.downloadUrl.mutationOptions(),
    onSuccess: ({ url }) => { window.open(url, '_blank', 'noopener'); },
  });
  const reprocessM = useMutation({
    ...trpc.document.reprocess.mutationOptions(),
    onSuccess: () => { router.refresh(); },
  });

  const view = extractedView(doc.extracted);

  return (
    <li className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-subhead font-semibold text-ink truncate hover:text-ai text-left"
        >
          {doc.filename}
        </button>
        <span className={`px-2 py-0.5 rounded-full text-small whitespace-nowrap ${STATUS_STYLES[doc.status] ?? ''}`}>
          {t(`status.${doc.status}`)}
        </span>
        {doc.docType && (
          <span className="text-small text-hub-slate-600 font-mono">{doc.docType}</span>
        )}
        <span className="text-small text-hub-slate-600 ml-auto">{formatSize(doc.sizeBytes)}</span>
        <button
          type="button"
          onClick={() => downloadM.mutate({ tenantSlug, id: doc.id })}
          className="text-small text-primary hover:underline"
        >
          {t('download')}
        </button>
        {canManage && doc.status === 'failed' && (
          <button
            type="button"
            onClick={() => reprocessM.mutate({ tenantSlug, id: doc.id })}
            disabled={reprocessM.isPending}
            className="text-small text-warning hover:underline"
          >
            {t('reprocess')}
          </button>
        )}
      </div>

      {doc.status === 'failed' && doc.error && (
        <p className="mt-2 text-small text-warning">{t('fields.error')}: {doc.error}</p>
      )}

      {open && doc.status === 'indexed' && (
        <dl className="mt-3 border-t border-hub-slate-100 pt-3 grid gap-2 text-body">
          {view.summary && (
            <div>
              <dt className="text-small text-hub-slate-600">{t('fields.summary')}</dt>
              <dd className="text-hub-slate-600">{view.summary}</dd>
            </div>
          )}
          {view.entities && view.entities.length > 0 && (
            <div>
              <dt className="text-small text-hub-slate-600">{t('fields.entities')}</dt>
              <dd className="flex flex-wrap gap-1 mt-1">
                {view.entities.map((e) => (
                  <span key={e} className="px-2 py-0.5 rounded-full bg-hub-slate-100 text-hub-slate-600 text-small">{e}</span>
                ))}
              </dd>
            </div>
          )}
          {view.chunks !== undefined && (
            <div>
              <dt className="text-small text-hub-slate-600">{t('fields.chunks')}</dt>
              <dd className="text-hub-slate-600">{view.chunks}</dd>
            </div>
          )}
        </dl>
      )}
    </li>
  );
}
