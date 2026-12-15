'use server';

import { hasPermission } from '@hub/core';
import { TRPCError } from '@trpc/server';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { crmDocumentRouter } from '@/server/routers/crm-document';
import { getCrmCaller } from './data';

const Scope = z.object({
  tenantSlug: z.string().min(1), targetType: z.enum(['account', 'contact', 'deal', 'task']), targetId: z.string().uuid(),
});

async function changeLink(mode: 'attach' | 'detach', formData: FormData): Promise<void> {
  const scope = Scope.safeParse({
    tenantSlug: formData.get('tenantSlug'), targetType: formData.get('targetType'), targetId: formData.get('targetId'),
  });
  if (!scope.success) notFound();
  const { session } = await getCrmCaller(scope.data.tenantSlug, 'crm.record.manage');
  if (!hasPermission(session.permissions, 'docs.view')) notFound();
  const section = {
    account: 'accounts', contact: 'contacts', deal: 'deals', task: 'tasks',
  }[scope.data.targetType];
  const base = `/app/${session.tenantSlug}/crm/${section}/${scope.data.targetId}`;
  const caller = crmDocumentRouter.createCaller({
    actorId: session.actorId, tenantSlug: session.tenantSlug, userPermissions: session.permissions,
  });
  try {
    if (mode === 'attach') {
      const documentId = z.string().uuid().parse(formData.get('documentId'));
      await caller.attach({ tenantSlug: session.tenantSlug, targetType: scope.data.targetType, targetId: scope.data.targetId, documentId });
    } else {
      const id = z.string().uuid().parse(formData.get('linkId'));
      await caller.detach({ tenantSlug: session.tenantSlug, id });
    }
  } catch (error) {
    const reason = (error instanceof TRPCError && error.code === 'BAD_REQUEST') || error instanceof z.ZodError
      ? 'invalid'
      : 'save_failed';
    redirect(`${base}?documentError=${reason}#crm-documents`);
  }
  revalidatePath(base);
  redirect(`${base}#crm-documents`);
}

export async function attachCrmDocumentAction(formData: FormData): Promise<void> {
  await changeLink('attach', formData);
}

export async function detachCrmDocumentAction(formData: FormData): Promise<void> {
  await changeLink('detach', formData);
}
