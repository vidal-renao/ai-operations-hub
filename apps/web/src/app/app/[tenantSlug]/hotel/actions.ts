'use server';

import { TRPCError } from '@trpc/server';
import { audit, hotelDateIsValid, getHotelSettingsForUpdate, listHotelRoomOptions, setHotelPublicBooking, withTenant } from '@hub/db';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getHotelCaller } from './data';
import { amountToMinor } from '../crm/msp/money-input';

const Id = z.union([z.literal(''), z.string().uuid()]);
const OptionalId = Id.transform((value) => value || null);
const OptionalText = z.string().transform((value) => value || null);
const CalendarDate = z
  .union([z.literal(''), z.string().refine(hotelDateIsValid)])
  .transform((value) => value || null);
const Status = z.enum(['request', 'pending', 'confirmed', 'cancelled']);

interface HotelSaveResult { path: string; error?: string }

function errorReason(error: unknown): string {
  if (
    error instanceof z.ZodError ||
    error instanceof RangeError ||
    (error instanceof TRPCError && error.code === 'BAD_REQUEST')
  )
    return 'invalid';
  if (error instanceof TRPCError && error.code === 'CONFLICT') return 'conflict';
  return 'save_failed';
}

async function saveHotelRecord(
  kind: 'guests' | 'rooms' | 'reservations',
  formData: FormData,
): Promise<HotelSaveResult> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getHotelCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/hotel/${kind}`;
  const currentId = Id.safeParse(formData.get('id'));
  const back = currentId.success && currentId.data ? currentId.data : 'new';
  let savedId: string;
  try {
    const id = Id.parse(formData.get('id'));
    if (kind === 'guests') {
      const input = {
        tenantSlug: session.tenantSlug,
        contactId: z.string().uuid().parse(formData.get('contactId')),
        preferences: OptionalText.parse(formData.get('preferences')),
      };
      const saved = id
        ? await caller.guests.update({ ...input, id })
        : await caller.guests.create(input);
      savedId = saved.id;
    } else if (kind === 'rooms') {
      const input = {
        tenantSlug: session.tenantSlug,
        label: z.string().trim().min(1).parse(formData.get('label')),
        roomType: z.string().trim().min(1).parse(formData.get('roomType')),
        notes: OptionalText.parse(formData.get('notes')),
      };
      const saved = id
        ? await caller.rooms.update({ ...input, id })
        : await caller.rooms.create(input);
      savedId = saved.id;
    } else {
      const input = {
        tenantSlug: session.tenantSlug,
        title: z.string().trim().min(1).parse(formData.get('title')),
        guestId: z.string().uuid().parse(formData.get('guestId')),
        status: Status.parse(formData.get('status')),
        companyAccountId: OptionalId.parse(formData.get('companyAccountId')),
        agencyAccountId: OptionalId.parse(formData.get('agencyAccountId')),
        roomId: OptionalId.parse(formData.get('roomId')),
        requestedRoomType: OptionalText.parse(formData.get('requestedRoomType')),
        checkIn: CalendarDate.parse(formData.get('checkIn')),
        checkOut: CalendarDate.parse(formData.get('checkOut')),
        preferences: OptionalText.parse(formData.get('preferences')),
        quoteNotes: OptionalText.parse(formData.get('quoteNotes')),
        notes: OptionalText.parse(formData.get('notes')),
      };
      const saved = id
        ? await caller.reservations.update({ ...input, id })
        : await caller.reservations.create(input);
      savedId = saved.id;
    }
  } catch (error) {
    return { path: `${base}/${back}`, error: errorReason(error) };
  }
  revalidatePath(base);
  revalidatePath(`/app/${session.tenantSlug}/dashboard`);
  const path = `${base}/${savedId}`;
  revalidatePath(path);
  return { path };
}

function redirectToResult({ path, error }: HotelSaveResult): never {
  redirect(error ? `${path}?error=${error}` : path);
}

export async function saveGuestAction(formData: FormData): Promise<void> {
  redirectToResult(await saveHotelRecord('guests', formData));
}
export async function saveRoomAction(formData: FormData): Promise<void> {
  redirectToResult(await saveHotelRecord('rooms', formData));
}
export async function saveReservationAction(formData: FormData): Promise<void> {
  redirectToResult(await saveHotelRecord('reservations', formData));
}
export async function submitReservationAction(formData: FormData): Promise<HotelSaveResult> {
  return saveHotelRecord('reservations', formData);
}

export async function setHotelSettingsAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getHotelCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/hotel/settings`;
  try {
    const policy = z.enum(['yes', 'no']).parse(formData.get('pendingBlocksRoom'));
    const currency = z
      .union([
        z.literal(''),
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{3}$/),
      ])
      .parse(formData.get('currency'));
    await caller.settings.set({
      tenantSlug: session.tenantSlug,
      pendingBlocksRoom: policy === 'yes',
      currency: currency || null,
    });
  } catch (error) {
    redirect(`${base}?error=${errorReason(error)}`);
  }
  revalidatePath(`/app/${session.tenantSlug}/hotel`);
  revalidatePath(`/app/${session.tenantSlug}/dashboard`);
  redirect(base);
}

export async function saveHotelQuoteAction(formData: FormData): Promise<void> {
  const tenantSlug = z.string().min(1).parse(formData.get('tenantSlug'));
  const { session, caller } = await getHotelCaller(tenantSlug, 'crm.record.manage');
  const id = z.string().uuid().parse(formData.get('id'));
  const base = `/app/${session.tenantSlug}/hotel/reservations/${id}`;
  try {
    const currency = z
      .string()
      .regex(/^[A-Z]{3}$/)
      .parse(formData.get('currency'));
    const pricingMode = z.enum(['manual', 'nightly']).parse(formData.get('pricingMode'));
    const amounts =
      pricingMode === 'manual'
        ? {
            manualTotalMinor: amountToMinor(
              z.string().parse(formData.get('manualAmount')),
              currency,
            ),
          }
        : {
            nightlyRateMinor: amountToMinor(
              z.string().parse(formData.get('nightlyRate')),
              currency,
            ),
          };
    await caller.reservations.quote({
      tenantSlug: session.tenantSlug,
      id,
      pricingMode,
      expectedCurrency: currency,
      ...amounts,
    });
  } catch (error) {
    redirect(`${base}?error=${errorReason(error)}`);
  }
  revalidatePath(base);
  revalidatePath(`/app/${session.tenantSlug}/dashboard`);
  redirect(base);
}

export async function setHotelWebBookingAction(tenantSlug: string, formData: FormData): Promise<void> {
  const { session, caller } = await getHotelCaller(tenantSlug, 'crm.record.manage');
  const base = `/app/${session.tenantSlug}/hotel/settings`;
  try {
    await caller.settings.get({ tenantSlug: session.tenantSlug });
    await withTenant(session.tenantId, async (db) => {
      const settings = await getHotelSettingsForUpdate(db, session.tenantId);
      if (!settings) throw new RangeError('Hotel settings must be configured');
      const enabled = formData.get('enabled') === 'yes';
      const currency = settings.currency;
      if (enabled && (!currency || currency !== formData.get('currency'))) throw new RangeError('Hotel currency changed');
      const roomTypes = new Set((await listHotelRoomOptions(db, session.tenantId)).map((room) => room.roomType));
      const rates = enabled && currency ? [...roomTypes].flatMap((roomType) => {
        const amount = z.string().trim().max(24).parse(formData.get(`rate:${roomType}`) ?? '');
        if (!amount) return [];
        const nightlyRateMinor = amountToMinor(amount, currency);
        if (!/^[1-9][0-9]{0,16}$/.test(nightlyRateMinor)) throw new RangeError('Invalid web rate');
        return [{ roomType, nightlyRateMinor }];
      }) : [];
      if (enabled && rates.length === 0) throw new RangeError('At least one web rate is required');
      await setHotelPublicBooking(db, session.tenantId, enabled && currency ? { currency, rates } : null);
      await audit(db, {
        tenantId: session.tenantId, actorId: session.actorId, action: 'hotel.settings.update',
        entityType: 'hotel_settings', entityId: session.tenantId, payload: { fields: ['publicBooking'], enabled },
      });
    });
  } catch (error) {
    redirect(`${base}?error=${errorReason(error)}`);
  }
  revalidatePath(`/book/${session.tenantSlug}`);
  redirect(base);
}
