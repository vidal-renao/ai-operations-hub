'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { CRM_DEAL_STAGES } from '@hub/db';
import { getCrmCaller } from './data';

const RelationId = z.union([z.literal(''), z.string().uuid()]).transform((value) => value || null);
const WorkInput = z.object({
  id: z.union([z.literal(''), z.string().uuid()]),
  title: z.string().trim().min(1),
  notes: z.string().trim().transform((value) => value || null),
});

async function saveWorkItem(kind: 'deals' | 'tasks', formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getCrmCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/crm/${kind}`;
  const parsed = WorkInput.safeParse({ id: formData.get('id'), title: formData.get('title'), notes: formData.get('notes') });
  if (!parsed.success) {
    const currentId = z.string().uuid().safeParse(formData.get('id'));
    redirect(`${base}/${currentId.success ? currentId.data : 'new'}?error=invalid`);
  }

  const { id, ...fields } = parsed.data;
  let savedId: string;
  try {
    if (kind === 'deals') {
      const input = {
        ...fields, tenantSlug: session.tenantSlug,
        accountId: z.string().uuid().parse(formData.get('accountId')),
        contactId: RelationId.parse(formData.get('contactId')),
        stage: z.enum(CRM_DEAL_STAGES).parse(formData.get('stage')),
        amount: z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/).parse(formData.get('amount')),
        currency: z.string().regex(/^[A-Z]{3}$/).parse(formData.get('currency')),
      };
      const saved = id ? await caller.deals.update({ ...input, id }) : await caller.deals.create(input);
      savedId = saved.id;
    } else {
      const dueAt = z.union([z.literal(''), z.string().datetime({ offset: true })]).parse(formData.get('dueAt'));
      const completed = z.union([z.literal('1'), z.null()]).parse(formData.get('completed'));
      const input = {
        ...fields, tenantSlug: session.tenantSlug, dueAt: dueAt || null,
        completed: completed === '1', dealId: RelationId.parse(formData.get('dealId')),
      };
      const saved = id ? await caller.tasks.update({ ...input, id }) : await caller.tasks.create(input);
      savedId = saved.id;
    }
  } catch (error) {
    const reason = (error instanceof TRPCError && error.code === 'BAD_REQUEST') || error instanceof z.ZodError
      ? 'invalid'
      : 'save_failed';
    redirect(`${base}/${id || 'new'}?error=${reason}`);
  }
  revalidatePath(base);
  redirect(`${base}/${savedId}`);
}

export async function saveDealAction(formData: FormData): Promise<void> {
  await saveWorkItem('deals', formData);
}

export async function saveTaskAction(formData: FormData): Promise<void> {
  await saveWorkItem('tasks', formData);
}
