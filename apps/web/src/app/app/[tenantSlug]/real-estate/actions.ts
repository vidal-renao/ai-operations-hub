'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { currencyMinorDigits } from '@/lib/msp-money';
import { majorToMinor } from '@/lib/real-estate-money';
import { getRealEstateCaller } from './data';
import type { RealEstateSection } from '@/components/real-estate/navigation';

const requiredId = z.string().uuid();
const optionalId = z.union([z.literal(''), requiredId]).transform((value) => value || null);
const optionalText = z.string().trim().max(10_000).transform((value) => value || null);
const requiredText = z.string().trim().min(1).max(255);
const nullableInteger = z.union([z.literal(''), z.coerce.number().int().min(0)]).transform((value) => value === '' ? null : value);

class CurrencyChangedError extends Error {}

function formText(formData: FormData, name: string): string {
  return z.string().parse(formData.get(name));
}

function optionalMoney(formData: FormData, name: string, currency: string | null): string | null {
  const value = (z.string().nullable().parse(formData.get(name)) ?? '').trim();
  if (!value) return null;
  if (!currency) throw new RangeError('Currency must be configured');
  return majorToMinor(value, currency);
}

function hasMoney(formData: FormData, name: string): boolean {
  return (z.string().nullable().parse(formData.get(name)) ?? '').trim().length > 0;
}

/** Use the currency displayed with the input, then compare it to the current snapshot. */
function submittedCurrency(formData: FormData, current: string | null, monetaryInput: boolean): string | null {
  const expected = z.string().parse(formData.get('expectedCurrency')).trim().toUpperCase();
  if (!expected) {
    if (monetaryInput) throw new RangeError('Configure currency before entering an amount');
    return null;
  }
  currencyMinorDigits(expected);
  if (monetaryInput && expected !== current) throw new CurrencyChangedError('Currency changed during editing');
  return expected;
}

async function save(section: RealEstateSection, formData: FormData): Promise<void> {
  const tenantSlug = requiredText.parse(formData.get('tenantSlug'));
  const { session, caller } = await getRealEstateCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/real-estate/${section}`;
  const id = optionalId.parse(formData.get('id'));
  let savedId: string;
  try {
    const settings = await caller.settings.get({ tenantSlug: session.tenantSlug });
    const notes = optionalText.parse(formData.get('notes'));
    if (section === 'properties') {
      const existing = id ? await caller.properties.get({ tenantSlug: session.tenantSlug, id }) : null;
      const currency = submittedCurrency(formData, existing?.currency ?? settings?.currency ?? null, hasMoney(formData, 'price'));
      const input = {
        tenantSlug: session.tenantSlug, title: requiredText.parse(formData.get('title')), notes,
        address: optionalText.parse(formData.get('address')),
        propertyType: optionalText.parse(formData.get('propertyType')),
        bedrooms: nullableInteger.parse(formData.get('bedrooms')),
        ownerContactId: optionalId.parse(formData.get('ownerContactId')),
        priceMinor: optionalMoney(formData, 'price', currency),
        ...(currency ? { expectedCurrency: currency } : {}),
      };
      savedId = (id ? await caller.properties.update({ ...input, id }) : await caller.properties.create(input)).id;
    } else if (section === 'prospects') {
      const existing = id ? await caller.prospects.get({ tenantSlug: session.tenantSlug, id }) : null;
      const currency = submittedCurrency(formData, existing?.currency ?? settings?.currency ?? null,
        hasMoney(formData, 'budgetMin') || hasMoney(formData, 'budgetMax'));
      const input = {
        tenantSlug: session.tenantSlug, contactId: requiredId.parse(formData.get('contactId')), notes,
        location: optionalText.parse(formData.get('location')),
        propertyType: optionalText.parse(formData.get('propertyType')),
        minBedrooms: nullableInteger.parse(formData.get('minBedrooms')),
        budgetMinMinor: optionalMoney(formData, 'budgetMin', currency),
        budgetMaxMinor: optionalMoney(formData, 'budgetMax', currency),
        ...(currency ? { expectedCurrency: currency } : {}),
      };
      savedId = (id ? await caller.prospects.update({ ...input, id }) : await caller.prospects.create(input)).id;
    } else if (section === 'visits') {
      const input = {
        tenantSlug: session.tenantSlug, propertyId: requiredId.parse(formData.get('propertyId')),
        contactId: requiredId.parse(formData.get('contactId')),
        startsAt: z.string().datetime({ offset: true }).parse(formData.get('startsAt')), notes,
      };
      savedId = (id ? await caller.visits.update({ ...input, id }) : await caller.visits.create(input)).id;
    } else if (section === 'offers') {
      const existing = id ? await caller.offers.get({ tenantSlug: session.tenantSlug, id }) : null;
      const currency = submittedCurrency(formData, existing?.currency ?? settings?.currency ?? null, true);
      const amountMinor = optionalMoney(formData, 'amount', currency);
      if (!amountMinor) throw new RangeError('Offer amount required');
      const input = {
        tenantSlug: session.tenantSlug, propertyId: requiredId.parse(formData.get('propertyId')),
        contactId: requiredId.parse(formData.get('contactId')),
        amountMinor, status: z.enum(['registered', 'accepted', 'rejected']).parse(formData.get('status')), notes,
        ...(currency ? { expectedCurrency: currency } : {}),
      };
      savedId = (id ? await caller.offers.update({ ...input, id }) : await caller.offers.create(input)).id;
    } else {
      const input = {
        tenantSlug: session.tenantSlug, propertyId: requiredId.parse(formData.get('propertyId')),
        contactId: optionalId.parse(formData.get('contactId')),
        offerId: optionalId.parse(formData.get('offerId')),
        status: z.enum(['open', 'closed', 'cancelled']).parse(formData.get('status')), notes,
      };
      savedId = (id ? await caller.operations.update({ ...input, id }) : await caller.operations.create(input)).id;
    }
  } catch (error) {
    const reason = error instanceof CurrencyChangedError || (error instanceof TRPCError && error.code === 'CONFLICT')
      ? 'currencyChanged'
      : error instanceof z.ZodError || error instanceof RangeError || (error instanceof TRPCError && error.code === 'BAD_REQUEST')
        ? 'invalid' : 'saveFailed';
    redirect(`${base}/${id ?? 'new'}?error=${reason}`);
  }
  revalidatePath(base);
  redirect(`${base}/${savedId}`);
}

export async function savePropertyAction(formData: FormData): Promise<void> { await save('properties', formData); }
export async function saveProspectAction(formData: FormData): Promise<void> { await save('prospects', formData); }
export async function saveVisitAction(formData: FormData): Promise<void> { await save('visits', formData); }
export async function saveOfferAction(formData: FormData): Promise<void> { await save('offers', formData); }
export async function saveOperationAction(formData: FormData): Promise<void> { await save('operations', formData); }

export async function setRealEstateCurrencyAction(formData: FormData): Promise<void> {
  const tenantSlug = requiredText.parse(formData.get('tenantSlug'));
  const { session, caller } = await getRealEstateCaller(tenantSlug, 'crm.record.manage');
  const currency = formText(formData, 'currency').trim().toUpperCase();
  try {
    currencyMinorDigits(currency);
    await caller.settings.setCurrency({ tenantSlug: session.tenantSlug, currency });
  } catch (error) {
    const reason = error instanceof TRPCError && error.code !== 'BAD_REQUEST' ? 'saveFailed' : 'invalid';
    redirect(`/app/${session.tenantSlug}/real-estate/settings?error=${reason}`);
  }
  revalidatePath(`/app/${session.tenantSlug}/real-estate`);
  redirect(`/app/${session.tenantSlug}/real-estate/settings?saved=1`);
}
