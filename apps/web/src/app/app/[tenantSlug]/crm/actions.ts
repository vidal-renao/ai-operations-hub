'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { getCrmCaller } from './data';

const OptionalText = z.string().trim().transform((value) => value || null);
const RecordInput = z.object({
  id: z.union([z.literal(''), z.string().uuid()]),
  name: z.string().trim().min(1),
  email: OptionalText.pipe(z.string().email().nullable()),
  phone: OptionalText,
  notes: OptionalText,
});

async function saveRecord(kind: 'contacts' | 'accounts', formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getCrmCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/crm/${kind}`;
  const parsed = RecordInput.safeParse({
    id: formData.get('id'),
    name: formData.get('name'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    notes: formData.get('notes'),
  });
  if (!parsed.success) {
    const currentId = z.string().uuid().safeParse(formData.get('id'));
    redirect(`${base}/${currentId.success ? currentId.data : 'new'}?error=invalid`);
  }

  const { id, ...fields } = parsed.data;
  let savedId: string;
  try {
    if (kind === 'contacts') {
      const account = z.union([z.literal(''), z.string().uuid()]).parse(formData.get('accountId'));
      const input = { ...fields, tenantSlug: session.tenantSlug, accountId: account || null };
      const saved = id
        ? await caller.contacts.update({ ...input, id })
        : await caller.contacts.create(input);
      savedId = saved.id;
    } else {
      const input = { ...fields, tenantSlug: session.tenantSlug };
      const saved = id
        ? await caller.accounts.update({ ...input, id })
        : await caller.accounts.create(input);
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

export async function saveContactAction(formData: FormData): Promise<void> {
  await saveRecord('contacts', formData);
}

export async function saveAccountAction(formData: FormData): Promise<void> {
  await saveRecord('accounts', formData);
}
