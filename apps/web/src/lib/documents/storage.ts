/**
 * Supabase Storage access for the `hub-documents` bucket (ADR-004).
 *
 * Server-only (service role). The browser NEVER holds Supabase credentials — it
 * receives short-lived signed URLs. File bytes never pass through a Vercel function
 * on upload (direct browser → Storage); the extraction pipeline downloads server-side.
 *
 * Raw fetch on the Storage REST API — three endpoints don't justify an SDK dependency.
 */

const BUCKET = 'hub-documents';

class StorageConfigError extends Error {
  constructor(name: string) {
    super(`${name} is required for document storage. Set it in Vercel env / .env.local.`);
    this.name = 'StorageConfigError';
  }
}

export class StorageHttpError extends Error {
  constructor(readonly status: number, operation: string, detail: string) {
    super(`storage ${operation} failed (${status}): ${detail}`);
    this.name = 'StorageHttpError';
  }
}

function baseUrl(): string {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL']?.trim();
  if (!url) throw new StorageConfigError('NEXT_PUBLIC_SUPABASE_URL');
  return url.replace(/\/$/, '');
}

function serviceKey(): string {
  // BOM/trim hardening — same regression class as ANTHROPIC_API_KEY (9dbf89f).
  const raw = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
  const key = (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).trim();
  if (!key) throw new StorageConfigError('SUPABASE_SERVICE_ROLE_KEY');
  return key;
}

function authHeaders(): Record<string, string> {
  const key = serviceKey();
  return { Authorization: `Bearer ${key}`, apikey: key };
}

async function errorDetail(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 300);
  } catch {
    return '<unreadable body>';
  }
}

/** Builds the tenant-scoped object key (ADR-004 §1). */
export function objectKey(tenantId: string, documentId: string, filename: string): string {
  // Allow only word chars, dot and dash — no path separators or control chars.
  const safe = filename.replace(/[^\w.\-]/g, '_').slice(0, 120);
  return `${tenantId}/${documentId}/${safe}`;
}

/**
 * Creates a signed UPLOAD URL — the browser PUTs the file directly to Storage.
 * Returns the absolute URL (token embedded); valid for ~2h (Supabase default).
 */
export async function createSignedUploadUrl(key: string): Promise<string> {
  const res = await fetch(`${baseUrl()}/storage/v1/object/upload/sign/${BUCKET}/${key}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new StorageHttpError(res.status, 'sign-upload', await errorDetail(res));
  const body = (await res.json()) as { url?: string };
  if (!body.url) throw new StorageHttpError(res.status, 'sign-upload', 'no url in response');
  return `${baseUrl()}/storage/v1${body.url}`;
}

/** Creates a short-lived signed DOWNLOAD URL (default 60s) for user-facing reads. */
export async function createSignedDownloadUrl(key: string, expiresInSeconds = 60): Promise<string> {
  const res = await fetch(`${baseUrl()}/storage/v1/object/sign/${BUCKET}/${key}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });
  if (!res.ok) throw new StorageHttpError(res.status, 'sign-download', await errorDetail(res));
  const body = (await res.json()) as { signedURL?: string };
  if (!body.signedURL) throw new StorageHttpError(res.status, 'sign-download', 'no signedURL in response');
  return `${baseUrl()}/storage/v1${body.signedURL}`;
}

/** Downloads object bytes server-side (extraction pipeline). */
export async function downloadObject(key: string): Promise<Uint8Array> {
  const res = await fetch(`${baseUrl()}/storage/v1/object/${BUCKET}/${key}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new StorageHttpError(res.status, 'download', await errorDetail(res));
  return new Uint8Array(await res.arrayBuffer());
}

/** Existence check used by confirmUpload — the row is only created for a real object. */
export async function objectExists(key: string): Promise<boolean> {
  const res = await fetch(`${baseUrl()}/storage/v1/object/info/${BUCKET}/${key}`, {
    headers: authHeaders(),
  });
  if (res.status === 404 || res.status === 400) return false;
  if (!res.ok) throw new StorageHttpError(res.status, 'info', await errorDetail(res));
  return true;
}
