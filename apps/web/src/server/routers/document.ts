import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import {
  withTenant, getOrganizationBySlug, audit,
  listDocuments, getDocument, createDocument,
  listWorkflows, createWorkflow, createWorkflowRun,
} from '@hub/db';
import { router, permissionProcedure } from '../trpc.js';
import {
  objectKey, createSignedUploadUrl, createSignedDownloadUrl, objectExists,
} from '@/lib/documents/storage';
import { validateUpload, ALLOWED_FILE_TYPES } from '@/lib/documents/types';

const TenantInput = z.object({ tenantSlug: z.string().min(1) });

const UPLOAD_REJECTIONS: Record<string, string> = {
  'mime-not-allowed':   'File type not allowed. Allowed: PDF, JPG, PNG, DOCX, XLSX.',
  'extension-mismatch': 'File extension does not match its type.',
  'too-large':          'File exceeds the size limit for its type.',
  'empty':              'File is empty.',
};

/** Per-tenant system workflow that runs the doc.process pipeline (ADR-004 §5). */
const SYSTEM_WORKFLOW_NAME = 'document-processing';

export const systemWorkflowGraph = {
  version: 1,
  nodes: [
    {
      id: 'doc-trigger', name: 'Document uploaded', type: 'trigger',
      position: { x: 0, y: 0 }, config: { event: 'manual' },
    },
    {
      id: 'doc-process', name: 'Process document', type: 'action',
      position: { x: 240, y: 0 },
      config: { action: 'doc.process', params: { documentId: '{{trigger.documentId}}' } },
    },
  ],
  edges: [{ id: 'e-doc-1', from: 'doc-trigger', to: 'doc-process' }],
};

async function resolveTenantId(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: `Tenant '${slug}' not found` });
  return org.id;
}

const DocumentOut = z.object({
  id:        z.string(),
  filename:  z.string(),
  mime:      z.string(),
  sizeBytes: z.number(),
  docType:   z.string().nullable(),
  status:    z.string(),
  error:     z.string().nullable(),
  extracted: z.unknown().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const documentRouter = router({

  list: permissionProcedure('docs.view')
    .input(TenantInput)
    .output(z.array(DocumentOut))
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listDocuments(db, tenantId));
    }),

  get: permissionProcedure('docs.view')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .output(DocumentOut)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const doc = await withTenant(tenantId, (db) => getDocument(db, tenantId, input.id));
      if (!doc) throw new TRPCError({ code: 'NOT_FOUND', message: 'Document not found' });
      return doc;
    }),

  /** Short-lived signed download URL (60s) — bytes come straight from Storage. */
  downloadUrl: permissionProcedure('docs.view')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .output(z.object({ url: z.string() }))
    .mutation(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const doc = await withTenant(tenantId, (db) => getDocument(db, tenantId, input.id));
      if (!doc) throw new TRPCError({ code: 'NOT_FOUND', message: 'Document not found' });
      return { url: await createSignedDownloadUrl(doc.storageKey) };
    }),

  /**
   * Step 1 of upload (ADR-004 §1): validate against the whitelist, mint the
   * tenant-scoped object key and a signed upload URL. The browser PUTs the file
   * DIRECTLY to Storage — bytes never pass through this server.
   */
  createUploadUrl: permissionProcedure('docs.manage')
    .input(TenantInput.extend({
      filename:  z.string().min(1).max(255),
      mime:      z.string().min(1).max(255),
      sizeBytes: z.number().int().positive(),
    }))
    .output(z.object({ documentId: z.string(), storageKey: z.string(), uploadUrl: z.string() }))
    .mutation(async ({ input }) => {
      // Boundary check first — a rejected file never touches the DB or Storage.
      const validation = validateUpload(input.filename, input.mime, input.sizeBytes);
      if (!validation.ok) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: UPLOAD_REJECTIONS[validation.reason] ?? 'Upload rejected' });
      }

      const tenantId = await resolveTenantId(input.tenantSlug);
      const documentId = randomUUID();
      const storageKey = objectKey(tenantId, documentId, input.filename);
      const uploadUrl = await createSignedUploadUrl(storageKey);
      return { documentId, storageKey, uploadUrl };
    }),

  /**
   * Step 2: after the direct upload succeeded, create the document row and
   * enqueue processing on the workflow queue (async — status via `get`).
   */
  confirmUpload: permissionProcedure('docs.manage')
    .input(TenantInput.extend({
      documentId: z.string().uuid(),
      filename:   z.string().min(1).max(255),
      mime:       z.string().min(1).max(255),
      sizeBytes:  z.number().int().positive(),
    }))
    .output(z.object({ id: z.string(), status: z.string(), runId: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const validation = validateUpload(input.filename, input.mime, input.sizeBytes);
      if (!validation.ok) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: UPLOAD_REJECTIONS[validation.reason] ?? 'Upload rejected' });
      }

      const tenantId = await resolveTenantId(input.tenantSlug);

      // The key is derived, never client-supplied — a client cannot point the row
      // at another tenant's object.
      const storageKey = objectKey(tenantId, input.documentId, input.filename);
      if (!(await objectExists(storageKey))) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'No uploaded object found for this document.' });
      }

      const result = await withTenant(tenantId, async (db) => {
        const doc = await createDocument(db, {
          id:         input.documentId,
          tenantId,
          sourceId:   null,
          filename:   input.filename,
          mime:       input.mime,
          sizeBytes:  input.sizeBytes,
          storageKey,
          status:     'uploaded',
          createdBy:  ctx.actorId,
        });

        const existing = (await listWorkflows(db, tenantId)).find((w) => w.name === SYSTEM_WORKFLOW_NAME);
        const wf = existing ?? (await createWorkflow(db, {
          tenantId,
          name:        SYSTEM_WORKFLOW_NAME,
          description: 'System: document extraction + indexing pipeline (M6b, ADR-004). Do not edit.',
          status:      'active',
          graph:       systemWorkflowGraph,
        }));

        const run = await createWorkflowRun(db, {
          tenantId,
          workflowId:     wf.id,
          status:         'queued',
          triggerPayload: { documentId: doc.id },
          steps:          [],
        });

        await audit(db, {
          tenantId, actorId: ctx.actorId,
          action: 'document.upload', entityType: 'document', entityId: doc.id,
          payload: { filename: doc.filename, mime: doc.mime, sizeBytes: doc.sizeBytes, runId: run.id },
        });

        return { id: doc.id, status: doc.status, runId: run.id };
      });

      return result;
    }),

  /** Re-enqueue processing for a document (e.g. after `failed`). */
  reprocess: permissionProcedure('docs.manage')
    .input(TenantInput.extend({ id: z.string().uuid() }))
    .output(z.object({ runId: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);

      return withTenant(tenantId, async (db) => {
        const doc = await getDocument(db, tenantId, input.id);
        if (!doc) throw new TRPCError({ code: 'NOT_FOUND', message: 'Document not found' });

        const wf = (await listWorkflows(db, tenantId)).find((w) => w.name === SYSTEM_WORKFLOW_NAME);
        if (!wf) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'No document-processing workflow for this tenant yet.' });

        const run = await createWorkflowRun(db, {
          tenantId,
          workflowId:     wf.id,
          status:         'queued',
          triggerPayload: { documentId: doc.id },
          steps:          [],
        });

        await audit(db, {
          tenantId, actorId: ctx.actorId,
          action: 'document.reprocess', entityType: 'document', entityId: doc.id,
          payload: { runId: run.id, previousStatus: doc.status },
        });

        return { runId: run.id };
      });
    }),

  /** Whitelist published to the UI so the file picker matches the boundary. */
  allowedTypes: permissionProcedure('docs.view')
    .input(TenantInput)
    .output(z.array(z.object({ mime: z.string(), extensions: z.array(z.string()), maxBytes: z.number() })))
    .query(async ({ input }) => {
      await resolveTenantId(input.tenantSlug);
      return ALLOWED_FILE_TYPES.map((t) => ({ mime: t.mime, extensions: [...t.extensions], maxBytes: t.maxBytes }));
    }),
});

export type DocumentRouter = typeof documentRouter;
