/**
 * Document Intelligence contracts (M6b, ADR-004).
 *
 * The upload whitelist is THE boundary: MIME and extension must both match a
 * whitelisted type and the per-type size cap — checked before a signed URL exists.
 */

export type DocumentKind = 'pdf' | 'image' | 'docx' | 'xlsx';

export interface AllowedFileType {
  kind:       DocumentKind;
  mime:       string;
  extensions: readonly string[];
  /** ADR-004 §6 — per-type cap (base64 inflation + provider limits already factored in). */
  maxBytes:   number;
}

const MB = 1024 * 1024;

export const ALLOWED_FILE_TYPES: readonly AllowedFileType[] = [
  { kind: 'pdf',   mime: 'application/pdf', extensions: ['pdf'],          maxBytes: 20 * MB },
  { kind: 'image', mime: 'image/jpeg',      extensions: ['jpg', 'jpeg'],  maxBytes: 5 * MB },
  { kind: 'image', mime: 'image/png',       extensions: ['png'],          maxBytes: 5 * MB },
  {
    kind: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extensions: ['docx'],
    maxBytes: 15 * MB,
  },
  {
    kind: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extensions: ['xlsx'],
    maxBytes: 15 * MB,
  },
] as const;

export type UploadValidation =
  | { ok: true; type: AllowedFileType }
  | { ok: false; reason: 'mime-not-allowed' | 'extension-mismatch' | 'too-large' | 'empty' };

/** Strict whitelist check: MIME AND extension must agree, size within the per-type cap. */
export function validateUpload(filename: string, mime: string, sizeBytes: number): UploadValidation {
  const type = ALLOWED_FILE_TYPES.find((t) => t.mime === mime.toLowerCase());
  if (!type) return { ok: false, reason: 'mime-not-allowed' };

  const ext = filename.toLowerCase().split('.').pop() ?? '';
  if (!type.extensions.includes(ext)) return { ok: false, reason: 'extension-mismatch' };

  if (sizeBytes <= 0) return { ok: false, reason: 'empty' };
  if (sizeBytes > type.maxBytes) return { ok: false, reason: 'too-large' };

  return { ok: true, type };
}

/**
 * Common extraction result — Phase B (PDF/image via Claude) and Phase C (Office via
 * local parse) both produce exactly this, so indexing never distinguishes the origin.
 */
export interface ExtractionResult {
  /** Full extracted text — chunked into hub.embedding, NOT stored on the document row. */
  text:     string;
  summary:  string;
  docType:  string;
  entities: string[];
  meta: {
    chars:   number;
    pages?:  number;
    sheets?: number;
  };
}
