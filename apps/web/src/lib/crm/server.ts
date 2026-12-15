/**
 * Server-only helpers shared by the CRM screens (spec 0010 task 3).
 * Data is read through the tRPC `crm` router via an in-process caller, so every screen goes
 * through the same `permissionProcedure` gates and Zod schemas as the API (FR-CRM-11 AC2) —
 * no SQL and no ORM in the web layer (NFR-CRM-08).
 */
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug } from '@hub/db';
import { getSession } from '@/lib/auth';
import { getLocale } from '@/lib/i18n';
import { crmRouter } from '@/server/routers/crm';
import type { TenantAccess } from '@/app/app/[tenantSlug]/authorize';
import type { CrmLocale } from './format';

export const VIEW_PERMISSION = 'crm.record.view';
export const MANAGE_PERMISSION = 'crm.record.manage';

export type CrmCaller = ReturnType<typeof crmRouter.createCaller>;

export interface CrmAccess {
  caller: CrmCaller;
  /** Identity and permissions the sector CRM data loaders need (activity, documents). */
  session: TenantAccess;
  canView: boolean;
  canManage: boolean;
  locale: CrmLocale;
}

async function tenantIdOrNotFound(slug: string): Promise<string> {
  const organization = await getOrganizationBySlug(slug);
  if (!organization) notFound();
  return organization.id;
}

export async function getCrmAccess(tenantSlug: string): Promise<CrmAccess> {
  const session = await getSession({ tenantSlug });
  const caller = crmRouter.createCaller({
    tenantSlug, userPermissions: session.permissions, actorId: session.actorId,
  });
  return {
    caller,
    session: { actorId: session.actorId, tenantSlug, tenantId: await tenantIdOrNotFound(tenantSlug), permissions: session.permissions },
    canView: hasPermission(session.permissions, VIEW_PERMISSION),
    canManage: hasPermission(session.permissions, MANAGE_PERMISSION),
    locale: await getLocale(),
  };
}

/** Uniform 404 for a missing record (never reveals whether it exists in another tenant). */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof TRPCError && e.code === 'NOT_FOUND') notFound();
    throw e;
  }
}

/** Like orNotFound, but for optional related records: a dangling reference renders as "none". */
export async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof TRPCError && e.code === 'NOT_FOUND') return null;
    throw e;
  }
}

export const BULK_PAGE_SIZE = 100;
const BULK_MAX_PAGES = 20;

/** Reads every page of a list (bounded: 20 pages x 100 rows); `truncated` flags a cut-off. */
export async function fetchAll<T>(
  load: (page: number) => Promise<{ items: T[]; total: number }>,
): Promise<{ items: T[]; truncated: boolean }> {
  const items: T[] = [];
  let total = 0;
  for (let page = 1; page <= BULK_MAX_PAGES; page += 1) {
    const res = await load(page);
    items.push(...res.items);
    total = res.total;
    if (items.length >= total || res.items.length === 0) break;
  }
  return { items, truncated: items.length < total };
}

export interface SelectOption { value: string; label: string }

/** Accounts for selects / name lookup (bounded; see fetchAll). */
export async function loadAccountOptions(caller: CrmCaller, tenantSlug: string): Promise<{ options: SelectOption[]; truncated: boolean }> {
  const { items, truncated } = await fetchAll((page) => caller.listAccounts({ tenantSlug, page, pageSize: BULK_PAGE_SIZE }));
  return { options: items.map((a) => ({ value: a.id, label: a.name })), truncated };
}

/** Contacts for selects (bounded; see fetchAll). */
export async function loadContactOptions(caller: CrmCaller, tenantSlug: string): Promise<{ options: SelectOption[]; truncated: boolean }> {
  const { items, truncated } = await fetchAll((page) => caller.listContacts({ tenantSlug, page, pageSize: BULK_PAGE_SIZE }));
  return { options: items.map((c) => ({ value: c.id, label: `${c.firstName} ${c.lastName}` })), truncated };
}
