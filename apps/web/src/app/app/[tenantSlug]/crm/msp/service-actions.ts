'use server';

import { TRPCError } from '@trpc/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getMspServiceCaller } from './service-data';
import { getCrmCaller } from '../data';
import { mspServiceRouter } from '@/server/routers/msp-service';

const Id = z.union([z.literal(''), z.string().uuid()]);

function errorCode(error: unknown): string {
  return error instanceof z.ZodError || (error instanceof TRPCError && error.code === 'BAD_REQUEST') ? 'invalid' : 'save_failed';
}

export async function saveMspAssetAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getMspServiceCaller(tenantSlug, true);
  const base = `/app/${session.tenantSlug}/crm/msp/assets`;
  const candidate = Id.safeParse(formData.get('id'));
  const back = candidate.success && candidate.data ? candidate.data : 'new';
  let id: string;
  try {
    const recordId = Id.parse(formData.get('id'));
    const fields = {
      accountId: z.string().uuid().parse(formData.get('accountId')),
      name: z.string().trim().min(1).max(255).parse(formData.get('name')),
      type: z.string().trim().min(1).max(64).parse(formData.get('type')),
      serialNumber: z.string().max(255).parse(formData.get('serialNumber')) || null,
    };
    const saved = recordId
      ? await caller.assets.update({ tenantSlug: session.tenantSlug, id: recordId, ...fields })
      : await caller.assets.create({ tenantSlug: session.tenantSlug, ...fields });
    id = saved.id;
  } catch (error) {
    redirect(`${base}/${back}?error=${errorCode(error)}`);
  }
  revalidatePath(base);
  redirect(`${base}/${id}`);
}

export async function saveMspMaintenanceAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getMspServiceCaller(tenantSlug, true);
  const base = `/app/${session.tenantSlug}/crm/msp/maintenance`;
  const candidate = Id.safeParse(formData.get('id'));
  const back = candidate.success && candidate.data ? candidate.data : 'new';
  let id: string;
  try {
    const recordId = Id.parse(formData.get('id'));
    const fields = {
      assetId: z.string().uuid().parse(formData.get('assetId')),
      title: z.string().trim().min(1).max(255).parse(formData.get('title')),
      scheduledAt: z.string().datetime({ offset: true }).parse(formData.get('scheduledAt')),
      notes: z.string().max(10_000).parse(formData.get('notes')) || null,
    };
    const saved = recordId
      ? await caller.maintenance.update({ tenantSlug: session.tenantSlug, id: recordId, ...fields })
      : await caller.maintenance.create({ tenantSlug: session.tenantSlug, ...fields });
    id = saved.id;
  } catch (error) {
    redirect(`${base}/${back}?error=${errorCode(error)}`);
  }
  revalidatePath(base);
  redirect(`${base}/${id}`);
}

export async function linkMspTicketContractAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session } = await getCrmCaller(tenantSlug, 'crm.record.manage');
  const caller = mspServiceRouter.createCaller({
    actorId: session.actorId, tenantSlug: session.tenantSlug, userPermissions: session.permissions,
  });
  const ticketId = z.string().uuid().parse(formData.get('ticketId'));
  const path = `/app/${session.tenantSlug}/itsm/tickets/${ticketId}`;
  try {
    const raw = z.string().parse(formData.get('contractId'));
    const contractId = raw ? z.string().uuid().parse(raw) : null;
    await caller.tickets.linkContract({ tenantSlug: session.tenantSlug, id: ticketId, contractId });
  } catch (error) {
    redirect(`${path}?contractError=${errorCode(error)}`);
  }
  revalidatePath(path);
  redirect(path);
}
