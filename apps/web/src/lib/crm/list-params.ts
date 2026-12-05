/**
 * List-page query parsing (spec 0010 FR-CRM-06 AC1): malformed filter / pagination values are
 * ignored (list shown without that filter), never an error. Pure and client-safe.
 */
import { DealStage, PageInput } from './schemas.js';
import type { DEAL_STAGES } from './schemas.js';

export type RawSearchParams = Record<string, string | string[] | undefined>;

export interface ListParams {
  page: number;
  stage?: (typeof DEAL_STAGES)[number] | undefined;
  accountId?: string | undefined;
  search?: string | undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: string): boolean => UUID.test(v);

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function parseListParams(raw: RawSearchParams): ListParams {
  const out: ListParams = { page: 1 };

  const rawPage = first(raw['page']);
  if (rawPage !== undefined && /^\d+$/.test(rawPage)) {
    const p = PageInput.shape.page.safeParse(Number(rawPage));
    if (p.success) out.page = p.data;
  }

  const stage = DealStage.safeParse(first(raw['stage']));
  if (stage.success) out.stage = stage.data;

  const accountId = first(raw['accountId']);
  if (accountId !== undefined && UUID.test(accountId)) out.accountId = accountId;

  const search = first(raw['search'])?.trim();
  if (search !== undefined && search.length >= 1 && search.length <= 100) out.search = search;

  return out;
}

/** Builds a list URL from params + overrides; empty values and page 1 are omitted. */
export function listHref(path: string, params: ListParams, overrides: Partial<ListParams> = {}): string {
  const merged: ListParams = { ...params, ...overrides };
  const sp = new URLSearchParams();
  if (merged.page > 1) sp.set('page', String(merged.page));
  if (merged.stage !== undefined) sp.set('stage', merged.stage);
  if (merged.accountId !== undefined) sp.set('accountId', merged.accountId);
  if (merged.search !== undefined) sp.set('search', merged.search);
  const q = sp.toString();
  return q === '' ? path : `${path}?${q}`;
}

export function totalPages(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * Out-of-range pagination (e.g. `?page=50` on a 3-page list): when the requested page is empty
 * although records exist, returns the last valid page to redirect to; otherwise `null`.
 * Never returns the current page, so it cannot cause a redirect loop.
 */
export function outOfRangeRedirectPage(
  args: { page: number; pageSize: number; total: number; itemCount: number },
): number | null {
  const { page, pageSize, total, itemCount } = args;
  if (itemCount > 0 || total <= 0) return null;
  const last = totalPages(total, pageSize);
  return last === page ? null : last;
}
