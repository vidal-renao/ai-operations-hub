'use server';

import { TRPCError } from '@trpc/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { crmPageQuery } from '../data';
import { getMspCaller } from './data';
import { amountToMinor } from './money-input';

const Id = z.union([z.literal(''), z.string().uuid()]);
const Notes = z.string().transform((value) => value || null);
const DateInput = z
  .union([z.literal(''), z.string().datetime({ offset: true })])
  .transform((value) => value || null);
const Basic = z.object({ id: Id, title: z.string().trim().min(1), notes: Notes });
const Minutes = z
  .union([z.literal(''), z.coerce.number().int().positive().max(10_000_000)])
  .transform((value) => (value === '' ? null : value));

function metadata(formData: FormData) {
  return Basic.parse({
    id: formData.get('id'),
    title: formData.get('title'),
    notes: formData.get('notes'),
  });
}

function failureReason(error: unknown): string {
  if (
    error instanceof z.ZodError ||
    error instanceof RangeError ||
    (error instanceof TRPCError && error.code === 'BAD_REQUEST')
  )
    return 'invalid';
  if (error instanceof TRPCError && error.code === 'PRECONDITION_FAILED')
    return 'currency_required';
  return 'save_failed';
}

function parsePricing(formData: FormData, currency: string) {
  const pricingMode = z.enum(['manual', 'lines']).parse(formData.get('pricingMode'));
  if (pricingMode === 'manual') {
    const amount = z.string().parse(formData.get('manualAmount'));
    return { pricingMode, manualTotalMinor: amountToMinor(amount, currency), lines: [] };
  }
  const descriptions = z.array(z.string()).min(1).max(100).parse(formData.getAll('description'));
  const quantities = z.array(z.string()).parse(formData.getAll('quantity'));
  const prices = z.array(z.string()).parse(formData.getAll('unitPrice'));
  if (descriptions.length !== quantities.length || descriptions.length !== prices.length)
    throw new RangeError('Invalid quote rows');
  const lines = descriptions.map((description, index) => ({
    description,
    quantity: quantities[index]!.trim().replace(',', '.'),
    unitPriceMinor: amountToMinor(prices[index]!, currency),
  }));
  return { pricingMode, lines };
}

export async function saveContractAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getMspCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/crm/msp/contracts`;
  const currentId = Id.safeParse(formData.get('id'));
  const back = currentId.success && currentId.data ? currentId.data : 'new';
  let savedId: string;
  try {
    const { id, ...fields } = metadata(formData);
    const input = {
      ...fields,
      tenantSlug: session.tenantSlug,
      accountId: z.string().uuid().parse(formData.get('accountId')),
      startsAt: DateInput.parse(formData.get('startsAt')),
      renewsAt: DateInput.parse(formData.get('renewsAt')),
      slaMode: z
        .enum(['business_hours', 'continuous', 'record_only'])
        .parse(formData.get('slaMode')),
      responseLowMinutes: Minutes.parse(formData.get('responseLowMinutes')),
      responseMediumMinutes: Minutes.parse(formData.get('responseMediumMinutes')),
      responseHighMinutes: Minutes.parse(formData.get('responseHighMinutes')),
      responseCriticalMinutes: Minutes.parse(formData.get('responseCriticalMinutes')),
    };
    const saved = id
      ? await caller.contracts.update({ ...input, id })
      : await caller.contracts.create(input);
    savedId = saved.id;
  } catch (error) {
    redirect(`${base}/${back}?error=${failureReason(error)}`);
  }
  revalidatePath(base);
  redirect(`${base}/${savedId}`);
}

export async function saveQuoteAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getMspCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/crm/msp/quotes`;
  const currentId = Id.safeParse(formData.get('id'));
  const back = currentId.success && currentId.data ? currentId.data : 'new';
  let savedId: string;
  try {
    const { id, ...fields } = metadata(formData);
    if (id) {
      const saved = await caller.quotes.update({ ...fields, tenantSlug: session.tenantSlug, id });
      savedId = saved.id;
    } else {
      const currency = z
        .string()
        .regex(/^[A-Z]{3}$/)
        .parse(formData.get('currency'));
      const pricing = parsePricing(formData, currency);
      const saved = await caller.quotes.create({
        ...fields,
        ...pricing,
        tenantSlug: session.tenantSlug,
        accountId: z.string().uuid().parse(formData.get('accountId')),
        expectedCurrency: currency,
      });
      savedId = saved.id;
    }
  } catch (error) {
    redirect(`${base}/${back}?error=${failureReason(error)}`);
  }
  revalidatePath(base);
  redirect(`${base}/${savedId}`);
}

export async function saveQuotePricingAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getMspCaller(tenantSlug, 'crm.record.manage');
  const id = z.string().uuid().parse(formData.get('id'));
  const base = `/app/${session.tenantSlug}/crm/msp/quotes/${id}`;
  const quote = await crmPageQuery(() => caller.quotes.get({ tenantSlug: session.tenantSlug, id }));
  try {
    await caller.quotes.setPricing({
      tenantSlug: session.tenantSlug,
      id,
      ...parsePricing(formData, quote.currency),
    });
  } catch (error) {
    redirect(`${base}?error=${failureReason(error)}`);
  }
  revalidatePath(base);
  redirect(base);
}

export async function setQuoteStatusAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getMspCaller(tenantSlug, 'crm.record.manage');
  const id = z.string().uuid().parse(formData.get('id'));
  const base = `/app/${session.tenantSlug}/crm/msp/quotes/${id}`;
  try {
    const status = z.enum(['sent', 'accepted', 'rejected']).parse(formData.get('status'));
    await caller.quotes.setStatus({ tenantSlug: session.tenantSlug, id, status });
  } catch (error) {
    redirect(`${base}?error=${failureReason(error)}`);
  }
  revalidatePath(base);
  redirect(base);
}

export async function setMspCurrencyAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getMspCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/crm/msp/settings`;
  try {
    const currency = z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .parse(formData.get('currency'));
    await caller.settings.setCurrency({ tenantSlug: session.tenantSlug, currency });
  } catch (error) {
    redirect(`${base}?error=${failureReason(error)}`);
  }
  revalidatePath(base);
  redirect(base);
}
